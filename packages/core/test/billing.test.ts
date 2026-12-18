import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import {
  DomainError, FakeGateway, brandWalletView, confirmCheckout, decideUser, expireSubscriptions, handleWebhook, hashPassword,
  listPlans, registerBrand, settlePayment, startPlanPurchase, startTopup, startUpgrade, type SessionUser,
} from '../src/index.js';

let db: TestDb;
let admin: SessionUser;
let brand: SessionUser;
const gw = new FakeGateway();
let n = 0;

async function newBrand(): Promise<SessionUser> {
  const email = `brand${++n}@example.test`;
  const id = await registerBrand(db.pool, { email, password: 'Passw0rd12345', displayName: 'B', businessName: 'B Co' });
  await decideUser(db.pool, admin, id, 'approve');
  return { id, role: 'brand', email, displayName: 'B', status: 'approved' };
}
const code = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as DomainError).code; } };
const planId = async (name: string) => (await db.pool.query('select id from plans where name = $1', [name])).rows[0].id as string;
const balance = async (id: string) => Number((await db.pool.query(`select balance_paise from accounts where owner_user_id = $1 and kind = 'brand_wallet'`, [id])).rows[0].balance_paise);
const cash = async () => Number((await db.pool.query(`select balance_paise from accounts where kind = 'platform_cash'`)).rows[0].balance_paise);

async function pay(order: { gatewayOrderId: string }, payId: string) {
  return confirmCheckout(db.pool, gw, brand, order.gatewayOrderId, payId, gw.sign(order.gatewayOrderId, payId));
}

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.pool.query(
    `insert into users (role, email, password_hash, display_name, status) values ('admin', 'admin@example.test', $1, 'Admin', 'approved') returning id`,
    [await hashPassword('AdminPass123')]);
  admin = { id: r.rows[0].id, role: 'admin', email: 'admin@example.test', displayName: 'Admin', status: 'approved' };
  brand = await newBrand();
}, 60_000);
afterAll(async () => { await db.drop(); });

describe('plans and wallet', () => {
  it('lists sample plans and top-up packs', async () => {
    const l = await listPlans(db.pool);
    expect(l.plans.map((p) => p.name)).toEqual(['Starter', 'Growth', 'Business']);
    expect(l.topupPacks.length).toBe(4);
  });

  it('plan purchase credits the wallet only after a valid signature', async () => {
    const o = await startPlanPurchase(db.pool, gw, brand, await planId('Growth'));
    expect(await code(confirmCheckout(db.pool, gw, brand, o.gatewayOrderId, 'pay_1', 'forged'))).toBe('bad_signature');
    expect(await balance(brand.id)).toBe(0);
    expect(await pay(o, 'pay_1')).toMatchObject({ status: 'paid', replayed: false });
    expect(await balance(brand.id)).toBe(499900);
    expect(await cash()).toBe(-499900);
    const v = await brandWalletView(db.pool, brand);
    expect(v.subscription).toMatchObject({ plan: 'Growth', campaignsLeft: 20 });
  });

  it('settling the same payment twice, even concurrently, credits once', async () => {
    const o = await startTopup(db.pool, gw, brand, 100000);
    const before = await balance(brand.id);
    const results = await Promise.all(Array.from({ length: 10 }, () => pay(o, 'pay_2')));
    expect(results.filter((r) => !r.replayed).length).toBe(1);
    expect(await balance(brand.id)).toBe(before + 100000);
  });

  it('cannot buy a second plan or top up below the minimum', async () => {
    expect(await code(startPlanPurchase(db.pool, gw, brand, await planId('Starter')))).toBe('has_plan');
    expect(await code(startTopup(db.pool, gw, brand, 1000))).toBe('below_minimum');
  });

  it('upgrade charges only the difference, keeps validity and usage, applies the new cap', async () => {
    const before = await db.pool.query(`select expires_at from subscriptions where brand_id = $1 and status = 'active'`, [brand.id]);
    await db.pool.query(`update subscriptions set campaigns_used = 3 where brand_id = $1 and status = 'active'`, [brand.id]);
    expect(await code(startUpgrade(db.pool, gw, brand, await planId('Starter')))).toBe('upgrade_only');
    const o = await startUpgrade(db.pool, gw, brand, await planId('Business'));
    expect(o.amountPaise).toBe(1499900 - 499900);
    await pay(o, 'pay_3');
    const sub = await db.pool.query(`select s.*, p.name from subscriptions s join plans p on p.id = s.plan_id where s.brand_id = $1 and s.status = 'active'`, [brand.id]);
    expect(sub.rowCount).toBe(1);
    expect(sub.rows[0]).toMatchObject({ name: 'Business', campaigns_used: 3 });
    expect(sub.rows[0].expires_at.getTime()).toBe(before.rows[0].expires_at.getTime());
    expect((await brandWalletView(db.pool, brand)).subscription?.campaignLimit).toBeNull();
  });

  it('webhook settles a captured payment and rejects a bad signature', async () => {
    const o = await startTopup(db.pool, gw, brand, 50000);
    const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_4', order_id: o.gatewayOrderId, amount: 50000 } } } });
    expect(await code(handleWebhook(db.pool, gw, body, 'nope'))).toBe('bad_signature');
    const before = await balance(brand.id);
    expect(await handleWebhook(db.pool, gw, body, gw.signWebhook(body))).toEqual({ handled: true });
    expect(await balance(brand.id)).toBe(before + 50000);
    // browser confirmation arriving afterwards is a no-op
    expect((await pay(o, 'pay_4')).replayed).toBe(true);
    expect(await balance(brand.id)).toBe(before + 50000);
  });

  it('an amount mismatch from the webhook is flagged for review and still credits nothing', async () => {
    const o = await startTopup(db.pool, gw, brand, 50000);
    const before = await balance(brand.id);
    expect((await settlePayment(db.pool, o.gatewayOrderId, 'pay_5', 40000)).status).toBe('review');
    expect(await balance(brand.id)).toBe(before);
  });

  it('expired plans block top-ups and are marked expired', async () => {
    const b2 = await newBrand();
    const o = await startPlanPurchase(db.pool, gw, b2, await planId('Starter'));
    await confirmCheckout(db.pool, gw, b2, o.gatewayOrderId, 'pay_6', gw.sign(o.gatewayOrderId, 'pay_6'));
    await db.pool.query(`update subscriptions set expires_at = now() - interval '1 day' where brand_id = $1`, [b2.id]);
    expect(await code(startTopup(db.pool, gw, b2, 50000))).toBe('no_plan');
    expect(await expireSubscriptions(db.pool)).toBe(1);
    expect(await balance(b2.id)).toBe(99900); // credit stays; only new campaigns are blocked
  });

  it('every ledger transaction still balances to zero', async () => {
    const r = await db.pool.query('select coalesce(sum(balance_paise), 0) as s from accounts');
    expect(Number(r.rows[0].s)).toBe(0);
  });
});
