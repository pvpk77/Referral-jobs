import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import { postTransaction, withTransaction } from '@rj/db';
import {
  DomainError, adminGetPan, adminRedemptions, closeTicket, createTicket, creatorEarnings, decideRedemption, decideUser, decryptField, encryptField,
  getTicket, hashPassword, leaderboard, listTickets, markRedemptionFailed, markRedemptionPaid, myPayoutDetails, myRedemptions, payoutBatchCsv,
  registerBrand, registerCreator, replyTicket, requestRedemption, setLeaderboardOptOut, setPan, setPayoutDetails, redemptionWindowOpen, type SessionUser,
} from '../src/index.js';

let db: TestDb;
let admin: SessionUser;
let n = 0;
const OPEN = new Date('2026-12-24T11:00:00+05:30');
const CLOSED = new Date('2026-12-26T11:00:00+05:30');
const code = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as DomainError).code; } };
const wallet = async (id: string, kind: string) => Number((await db.pool.query(`select balance_paise from accounts where owner_user_id = $1 and kind = $2`, [id, kind])).rows[0]?.balance_paise ?? 0);
const upi = { method: 'upi', upiId: 'cee@okbank' } as const;

async function creatorWith(paise: number, name = `Cee Person${++n}`): Promise<SessionUser> {
  const email = `c${++n}@example.test`;
  const id = await registerCreator(db.pool, { email, password: 'Passw0rd12345', displayName: name });
  await decideUser(db.pool, admin, id, 'approve');
  const u: SessionUser = { id, role: 'creator', email, displayName: name, status: 'approved' };
  await credit(u, paise);
  return u;
}
async function credit(u: SessionUser, paise: number, kind = 'creator_wallet') {
  if (paise <= 0) return;
  await withTransaction(db.pool, async (c) => {
    const w = (await c.query('select id from accounts where owner_user_id = $1 and kind = $2', [u.id, kind])).rows[0].id;
    const adj = (await c.query(`select id from accounts where kind = 'adjustment'`)).rows[0].id;
    await postTransaction(c, { kind: 'adjustment', idempotencyKey: `seed:${u.id}:${paise}:${Math.random()}`, entries: [{ accountId: adj, amountPaise: -BigInt(paise) }, { accountId: w, amountPaise: BigInt(paise) }] });
  });
}

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.pool.query(
    `insert into users (role, email, password_hash, display_name, status) values ('admin', 'admin@example.test', $1, 'Admin', 'approved') returning id`,
    [await hashPassword('AdminPass123')]);
  admin = { id: r.rows[0].id, role: 'admin', email: 'admin@example.test', displayName: 'Admin', status: 'approved' };
}, 60_000);
afterAll(async () => { await db.drop(); });

describe('encryption and payout details', () => {
  it('round-trips, uses a fresh IV each time, and detects tampering', () => {
    const a = encryptField('secret'), b = encryptField('secret');
    expect(a).not.toBe(b);
    expect(decryptField(a)).toBe('secret');
    const parts = a.split('.'); parts[3] = Buffer.from('x').toString('base64url');
    expect(() => decryptField(parts.join('.'))).toThrow();
  });

  it('validates UPI, bank and PAN; stores them encrypted and shows them masked', async () => {
    const c = await creatorWith(0);
    expect(await code(setPayoutDetails(db.pool, c, { method: 'upi', upiId: 'nope' }))).toBe('bad_upi');
    expect(await code(setPayoutDetails(db.pool, c, { method: 'bank', accountName: 'C', accountNumber: '123', ifsc: 'HDFC0001234' }))).toBe('bad_account');
    expect(await code(setPayoutDetails(db.pool, c, { method: 'bank', accountName: 'C', accountNumber: '123456789012', ifsc: 'BAD' }))).toBe('bad_ifsc');
    await setPayoutDetails(db.pool, c, { method: 'bank', accountName: 'Cee P', accountNumber: '123456789012', ifsc: 'hdfc0001234' });
    expect(await myPayoutDetails(db.pool, c)).toMatchObject({ method: 'bank', accountNumber: '••••9012', ifsc: 'HDFC0001234' });
    const raw = (await db.pool.query('select payout_encrypted from creator_profiles where user_id = $1', [c.id])).rows[0].payout_encrypted as string;
    expect(raw).not.toContain('123456789012');
    expect(await code(setPan(db.pool, c, 'bad'))).toBe('bad_pan');
    await setPan(db.pool, c, 'abcde1234f');
    expect(await adminGetPan(db.pool, admin, c.id)).toBe('ABCDE1234F');
    expect((await db.pool.query(`select count(*)::int as n from audit_log where action = 'pan.view'`)).rows[0].n).toBe(1);
  });
});

describe('redemptions', () => {
  it('only opens on the 24th and 25th (IST)', async () => {
    expect(await redemptionWindowOpen(db.pool, OPEN)).toBe(true);
    expect(await redemptionWindowOpen(db.pool, CLOSED)).toBe(false);
    const c = await creatorWith(100000);
    await setPayoutDetails(db.pool, c, upi);
    expect(await code(requestRedemption(db.pool, c, 60000, CLOSED))).toBe('window_closed');
  });

  it('needs payout details, a minimum, and enough balance', async () => {
    const c = await creatorWith(100000);
    expect(await code(requestRedemption(db.pool, c, 60000, OPEN))).toBe('no_payout_details');
    await setPayoutDetails(db.pool, c, upi);
    expect(await code(requestRedemption(db.pool, c, 1000, OPEN))).toBe('below_minimum');
    expect(await code(requestRedemption(db.pool, c, 200000, OPEN))).toBe('insufficient_funds');
    expect(await wallet(c.id, 'creator_wallet')).toBe(100000);
  });

  it('one open request at a time, even when two arrive together', async () => {
    const c = await creatorWith(500000);
    await setPayoutDetails(db.pool, c, upi);
    const res = await Promise.allSettled([requestRedemption(db.pool, c, 100000, OPEN), requestRedemption(db.pool, c, 100000, OPEN)]);
    expect(res.filter((r) => r.status === 'fulfilled').length).toBe(1);
    expect(await wallet(c.id, 'creator_wallet')).toBe(400000);
    expect(await wallet(c.id, 'redemption_hold')).toBe(100000);
    expect((await creatorEarnings(db.pool, c)).inPayoutPaise).toBe(100000);
  });

  it('approve then pay: money leaves the platform; the user can ask again after approval', async () => {
    const c = await creatorWith(300000);
    await setPayoutDetails(db.pool, c, upi);
    const id = await requestRedemption(db.pool, c, 100000, OPEN);
    await decideRedemption(db.pool, admin, id, 'approve'); // admin has no window
    expect(await code(markRedemptionPaid(db.pool, admin, id, ' '))).toBe('reference_required');
    const csv = await payoutBatchCsv(db.pool, admin);
    expect(csv).toContain('cee@okbank');
    expect(csv).toContain('1000.00');
    await markRedemptionPaid(db.pool, admin, id, 'UTR123456');
    expect(await code(markRedemptionPaid(db.pool, admin, id, 'UTR123456'))).toBe('bad_state');
    expect(await wallet(c.id, 'redemption_hold')).toBe(0);
    expect((await creatorEarnings(db.pool, c)).paidPaise).toBe(100000);
    expect((await myRedemptions(db.pool, c))[0]).toMatchObject({ status: 'paid', reference: 'UTR123456' });
    const next = await requestRedemption(db.pool, c, 100000, OPEN);
    expect(next).toBeTruthy();
  });

  it('rejection needs a reason and returns the money; a failed transfer does too', async () => {
    const c = await creatorWith(300000);
    await setPayoutDetails(db.pool, c, upi);
    const a = await requestRedemption(db.pool, c, 100000, OPEN);
    expect(await code(decideRedemption(db.pool, admin, a, 'reject'))).toBe('reason_required');
    await decideRedemption(db.pool, admin, a, 'reject', 'Details do not match profile');
    expect(await wallet(c.id, 'creator_wallet')).toBe(300000);
    const b = await requestRedemption(db.pool, c, 100000, OPEN);
    await decideRedemption(db.pool, admin, b, 'approve');
    await markRedemptionFailed(db.pool, admin, b, 'Bank returned the transfer');
    expect(await wallet(c.id, 'creator_wallet')).toBe(300000);
    expect((await adminRedemptions(db.pool, admin, 'failed')).some((x) => x.id === b)).toBe(true);
  });

  it('brands can take back unused credit the same way', async () => {
    const email = `brand${++n}@example.test`;
    const id = await registerBrand(db.pool, { email, password: 'Passw0rd12345', displayName: 'B', businessName: 'B Co' });
    await decideUser(db.pool, admin, id, 'approve');
    const b: SessionUser = { id, role: 'brand', email, displayName: 'B', status: 'approved' };
    await credit(b, 500000, 'brand_wallet');
    await setPayoutDetails(db.pool, b, { method: 'bank', accountName: 'B Co', accountNumber: '998877665544', ifsc: 'ICIC0000123' });
    await requestRedemption(db.pool, b, 200000, OPEN);
    expect(await wallet(id, 'brand_wallet')).toBe(300000);
    expect(await wallet(id, 'redemption_hold')).toBe(200000);
  });

  it('the books still balance', async () => {
    expect(Number((await db.pool.query('select coalesce(sum(balance_paise), 0) as s from accounts')).rows[0].s)).toBe(0);
  });
});

describe('support and leaderboard', () => {
  it('tickets: owner and admin only, status follows who spoke last', async () => {
    const a = await creatorWith(0), b = await creatorWith(0);
    const id = await createTicket(db.pool, a, 'Payment question', 'When do I get paid?');
    expect(await code(getTicket(db.pool, b, id))).toBe('forbidden');
    await replyTicket(db.pool, admin, id, 'On the 25th.');
    expect((await listTickets(db.pool, a))[0].status).toBe('answered');
    await replyTicket(db.pool, a, id, 'Thanks!');
    expect((await getTicket(db.pool, admin, id)).messages).toHaveLength(3);
    expect(await listTickets(db.pool, b)).toHaveLength(0);
    await closeTicket(db.pool, a, id);
    expect(await code(replyTicket(db.pool, a, id, 'more'))).toBe('closed');
  });

  it('leaderboard ranks approved earnings this month, shortens names and honours opt-out', async () => {
    const mk = async (name: string, earn: number) => {
      const u = await creatorWith(0, name);
      const camp = await db.pool.query(`select id from campaigns limit 1`);
      void camp;
      await db.pool.query(`insert into tasks (campaign_id, views_target, reward_paise, deadline_at, status) select id, 500, 1000, now(), 'approved' from campaigns limit 0`);
      return { u, earn };
    };
    // direct claim rows are enough to test ranking
    const u1 = (await mk('Asha Kumar', 90000)).u, u2 = (await mk('Ravi Shah', 120000)).u, u3 = (await mk('Hidden Person', 500000)).u;
    const brand = (await db.pool.query(`insert into users (role, email, password_hash, display_name, status) values ('brand','lb@x.test','x','B','approved') returning id`)).rows[0].id;
    const plan = (await db.pool.query(`select id from plans limit 1`)).rows[0].id;
    const sub = (await db.pool.query(`insert into subscriptions (brand_id, plan_id, expires_at) values ($1,$2, now() + interval '1 year') returning id`, [brand, plan])).rows[0].id;
    for (const [u, earn, i] of [[u1, 90000, 1], [u2, 120000, 2], [u3, 500000, 3]] as const) {
      const camp = (await db.pool.query(`insert into campaigns (brand_id, subscription_id, title, target_url, views_target, budget_paise) values ($1,$2,$3,'https://x.test',500,5000) returning id`, [brand, sub, `L${i}`])).rows[0].id;
      const task = (await db.pool.query(`insert into tasks (campaign_id, views_target, reward_paise, deadline_at) values ($1,500,1000, now()) returning id`, [camp])).rows[0].id;
      await db.pool.query(`insert into claims (task_id, creator_id, status, delivered_views, target_views, decided_at, reward_paise) values ($1,$2,'approved',500,500, now(), $3)`, [task, u.id, earn]);
    }
    await setLeaderboardOptOut(db.pool, u3, true);
    const lb = await leaderboard(db.pool, u1);
    expect(lb.top.map((x) => x.name)).toEqual(['Ravi S.', 'Asha K.']);
    expect(lb.me).toEqual({ rank: 2, earnedPaise: 90000 });
    expect(lb.top[1].isMe).toBe(true);
    expect((await leaderboard(db.pool, u3)).me).toBeNull();
  });
});
