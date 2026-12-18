import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import {
  DomainError, FakeGateway, adminTasks, assignTask, closeExpiredTasks, confirmCheckout, decideCampaign, decideClaim, decideUser, hashPassword,
  pendingClaims, quoteClaim, recordClick, registerBrand, registerCreator, requestClaim, startPlanPurchase, submitCampaign, taskStats, pruneViewEvents,
  type SessionUser,
} from '../src/index.js';

let db: TestDb;
let admin: SessionUser;
const gw = new FakeGateway();
let n = 0;
const code = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as DomainError).code; } };
const bal = async (sql: string, ...a: unknown[]) => Number((await db.pool.query(sql, a)).rows[0].balance_paise);
const wallet = (id: string, kind = 'brand_wallet') => bal(`select balance_paise from accounts where owner_user_id = $1 and kind = '${kind}'`, id);
const human = (i: number) => ({ ip: `10.0.${Math.floor(i / 250)}.${i % 250}`, userAgent: `Mozilla/5.0 (Phone ${i}) Safari`, country: 'IN' });

async function setup(views = 500, budget = 5000, reward = 4000, minPct = 30) {
  const email = `brand${++n}@example.test`;
  const bid = await registerBrand(db.pool, { email, password: 'Passw0rd12345', displayName: 'B', businessName: 'B Co' });
  await decideUser(db.pool, admin, bid, 'approve');
  const brand: SessionUser = { id: bid, role: 'brand', email, displayName: 'B', status: 'approved' };
  const pid = (await db.pool.query(`select id from plans where name = 'Growth'`)).rows[0].id;
  const o = await startPlanPurchase(db.pool, gw, brand, pid);
  await confirmCheckout(db.pool, gw, brand, o.gatewayOrderId, `pay_t${n}`, gw.sign(o.gatewayOrderId, `pay_t${n}`));
  const cemail = `creator${++n}@example.test`;
  const cid = await registerCreator(db.pool, { email: cemail, password: 'Passw0rd12345', displayName: 'Cee', niches: ['jobs'] });
  await decideUser(db.pool, admin, cid, 'approve');
  const creator: SessionUser = { id: cid, role: 'creator', email: cemail, displayName: 'Cee', status: 'approved' };
  const camp = await submitCampaign(db.pool, brand, { title: 'T', targetUrl: 'https://acme.test/x', viewsTarget: views, budgetPaise: budget });
  await decideCampaign(db.pool, admin, camp, 'approve', { rewardPaise: reward, deadlineAt: new Date(Date.now() + 7 * 86400_000), minDeliveryPct: minPct });
  const task = (await adminTasks(db.pool, admin)).find((t) => t.campaignId === camp)!;
  const { code: link } = await assignTask(db.pool, admin, task.id, cid);
  return { brand, creator, task, link, camp };
}
const clicks = async (link: string, from: number, count: number) => { for (let i = from; i < from + count; i++) await recordClick(db.pool, link, human(i)); };

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.pool.query(
    `insert into users (role, email, password_hash, display_name, status) values ('admin', 'admin@example.test', $1, 'Admin', 'approved') returning id`,
    [await hashPassword('AdminPass123')]);
  admin = { id: r.rows[0].id, role: 'admin', email: 'admin@example.test', displayName: 'Admin', status: 'approved' };
}, 60_000);
afterAll(async () => { await db.drop(); });

describe('view counting', () => {
  it('counts one eligible view per person, filters bots and other countries, and caps at the target', async () => {
    const { task, link } = await setup(500);
    const r1 = await recordClick(db.pool, link, human(1));
    expect(r1).toMatchObject({ targetUrl: 'https://acme.test/x', counted: true });
    expect((await recordClick(db.pool, link, human(1)))).toMatchObject({ counted: false, reason: 'duplicate' });
    expect(await recordClick(db.pool, link, { ip: '1.1.1.1', userAgent: 'Googlebot/2.1', country: 'IN' })).toMatchObject({ reason: 'bot' });
    expect(await recordClick(db.pool, link, { ip: '2.2.2.2', userAgent: 'Mozilla/5.0 Safari', country: 'US' })).toMatchObject({ reason: 'geo' });
    expect(await recordClick(db.pool, 'nope', human(2))).toBeNull();
    const s = await taskStats(db.pool, task.id);
    expect(s).toMatchObject({ clicks: 4, totalViews: 3, eligibleViews: 1 });
    expect(s.reasons).toMatchObject({ eligible: 1, duplicate: 1, bot: 1, geo: 1 });
  });

  it('is exact under concurrent clicks: never more eligible views than the target', async () => {
    const { task, link } = await setup(500);
    await Promise.all(Array.from({ length: 40 }, (_, i) => recordClick(db.pool, link, human(i + 100))));
    // push to target with sequential, then hammer past it in parallel
    await clicks(link, 200, 460);
    await Promise.all(Array.from({ length: 30 }, (_, i) => recordClick(db.pool, link, human(i + 900))));
    const t = (await db.pool.query('select eligible_views, status from tasks where id = $1', [task.id])).rows[0];
    expect(t).toEqual({ eligible_views: 500, status: 'target_reached' });
    expect((await taskStats(db.pool, task.id)).reasons.target_met).toBeGreaterThan(0);
  }, 60_000);

  it('stops counting after the deadline and prunes old raw events', async () => {
    const { task, link } = await setup(500);
    await recordClick(db.pool, link, human(1));
    expect((await recordClick(db.pool, link, human(2), new Date(Date.now() + 30 * 86400_000)))).toMatchObject({ reason: 'closed' });
    expect(await pruneViewEvents(db.pool, 90, new Date(Date.now() + 200 * 86400_000))).toBeGreaterThan(0);
    expect((await db.pool.query('select eligible_views from tasks where id = $1', [task.id])).rows[0].eligible_views).toBe(1);
  });
});

describe('claims and money', () => {
  it('the money rule', () => {
    expect(quoteClaim({ delivered: 500, target: 500, rewardPaise: 4000, budgetPaise: 5000, minDeliveryPct: 30 }))
      .toEqual({ deliveryPct: 100, rewardPaise: 4000, chargePaise: 5000, refundPaise: 0, marginPaise: 1000, belowMinimum: false });
    expect(quoteClaim({ delivered: 250, target: 500, rewardPaise: 4000, budgetPaise: 5000, minDeliveryPct: 30 }))
      .toEqual({ deliveryPct: 50, rewardPaise: 2000, chargePaise: 2500, refundPaise: 2500, marginPaise: 500, belowMinimum: false });
    expect(quoteClaim({ delivered: 100, target: 500, rewardPaise: 4000, budgetPaise: 5000, minDeliveryPct: 30 }))
      .toEqual({ deliveryPct: 20, rewardPaise: 0, chargePaise: 1000, refundPaise: 4000, marginPaise: 1000, belowMinimum: true });
  });

  it('full delivery: creator claims, admin approves, everyone is paid exactly once', async () => {
    const { brand, creator, task, link } = await setup(500, 5000, 4000);
    const before = await wallet(brand.id);
    expect(await code(requestClaim(db.pool, creator, task.id))).toBe('target_not_reached');
    await clicks(link, 1, 500);
    const claim = await requestClaim(db.pool, creator, task.id);
    expect(await code(requestClaim(db.pool, creator, task.id))).toBe('target_not_reached');
    expect((await pendingClaims(db.pool, admin)).find((c) => c.id === claim)!.quote.rewardPaise).toBe(4000);
    const results = await Promise.allSettled([decideClaim(db.pool, admin, claim, 'approve'), decideClaim(db.pool, admin, claim, 'approve')]);
    expect(results.filter((r) => r.status === 'fulfilled').length).toBe(1);
    expect(await wallet(creator.id, 'creator_wallet')).toBe(4000);
    expect(await wallet(brand.id)).toBe(before);
    expect(await bal(`select balance_paise from accounts where kind = 'platform_revenue'`)).toBeGreaterThanOrEqual(1000);
    expect((await db.pool.query(`select reliability_score from creator_profiles where user_id = $1`, [creator.id])).rows[0].reliability_score).toBe(73);
  }, 60_000);

  it('missed target at the deadline: system claim, reward reduced, unused budget returns, score drops', async () => {
    const { brand, creator, task, link } = await setup(500, 5000, 4000);
    const before = await wallet(brand.id);
    await clicks(link, 1, 250);
    const later = new Date(Date.now() + 8 * 86400_000);
    expect((await closeExpiredTasks(db.pool, later)).claimsCreated).toBeGreaterThanOrEqual(1);
    const claim = (await pendingClaims(db.pool, admin)).find((c) => c.taskId === task.id)!;
    expect(claim.systemCreated).toBe(true);
    const q = await decideClaim(db.pool, admin, claim.id, 'approve');
    expect(q).toMatchObject({ deliveryPct: 50, rewardPaise: 2000, refundPaise: 2500 });
    expect(await wallet(creator.id, 'creator_wallet')).toBe(2000);
    expect(await wallet(brand.id)).toBe(before + 2500);
    expect((await db.pool.query(`select reliability_score from creator_profiles where user_id = $1`, [creator.id])).rows[0].reliability_score).toBe(65);
  });

  it('below the minimum delivery the reward is zero and reliability drops by 10', async () => {
    const { creator, task, link } = await setup(500, 5000, 4000);
    await clicks(link, 1, 100);
    await closeExpiredTasks(db.pool, new Date(Date.now() + 8 * 86400_000));
    const claim = (await pendingClaims(db.pool, admin)).find((c) => c.taskId === task.id)!;
    expect(await decideClaim(db.pool, admin, claim.id, 'approve')).toMatchObject({ rewardPaise: 0, belowMinimum: true });
    expect(await wallet(creator.id, 'creator_wallet')).toBe(0);
    expect((await db.pool.query(`select reliability_score from creator_profiles where user_id = $1`, [creator.id])).rows[0].reliability_score).toBe(60);
  });

  it('rejection needs a reason, refunds the brand in full, and invalid traffic costs 15 points', async () => {
    const { brand, creator, task, link } = await setup(500, 5000, 4000);
    const before = await wallet(brand.id);
    await clicks(link, 1, 500);
    const claim = await requestClaim(db.pool, creator, task.id);
    expect(await code(decideClaim(db.pool, admin, claim, 'reject'))).toBe('reason_required');
    await decideClaim(db.pool, admin, claim, 'reject', 'Traffic came from one source', true);
    expect(await wallet(brand.id)).toBe(before + 5000);
    expect(await wallet(creator.id, 'creator_wallet')).toBe(0);
    expect((await db.pool.query(`select reliability_score from creator_profiles where user_id = $1`, [creator.id])).rows[0].reliability_score).toBe(55);
  }, 60_000);

  it('an unassigned task past its deadline expires and returns the whole budget and the slot', async () => {
    const email = `brand${++n}@example.test`;
    const bid = await registerBrand(db.pool, { email, password: 'Passw0rd12345', displayName: 'B', businessName: 'B Co' });
    await decideUser(db.pool, admin, bid, 'approve');
    const brand: SessionUser = { id: bid, role: 'brand', email, displayName: 'B', status: 'approved' };
    const o = await startPlanPurchase(db.pool, gw, brand, (await db.pool.query(`select id from plans where name = 'Growth'`)).rows[0].id);
    await confirmCheckout(db.pool, gw, brand, o.gatewayOrderId, `pay_u${n}`, gw.sign(o.gatewayOrderId, `pay_u${n}`));
    const camp = await submitCampaign(db.pool, brand, { title: 'U', targetUrl: 'https://acme.test/u', viewsTarget: 500, budgetPaise: 5000 });
    await decideCampaign(db.pool, admin, camp, 'approve', { rewardPaise: 3000, deadlineAt: new Date(Date.now() + 86400_000) });
    expect((await closeExpiredTasks(db.pool, new Date(Date.now() + 2 * 86400_000))).releasedUnassigned).toBeGreaterThanOrEqual(1);
    expect(await wallet(brand.id)).toBe(499900);
    expect((await db.pool.query(`select campaigns_used from subscriptions where brand_id = $1 and status = 'active'`, [bid])).rows[0].campaigns_used).toBe(0);
  });

  it('the books still balance to zero', async () => {
    expect(await bal('select coalesce(sum(balance_paise), 0) as balance_paise from accounts')).toBe(0);
  });
});
