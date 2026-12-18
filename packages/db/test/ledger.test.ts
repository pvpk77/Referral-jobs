import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, makeAccount, makeUser, type TestDb } from './helpers.js';
import { InsufficientFunds, postTransaction, withTransaction } from '../src/ledger.js';

let db: TestDb;
beforeAll(async () => { db = await createTestDb(); }, 60_000);
afterAll(async () => { await db.drop(); });

const balance = async (id: string) =>
  BigInt((await db.pool.query('select balance_paise from accounts where id = $1', [id])).rows[0].balance_paise);

describe('ledger', () => {
  it('posts a balanced transaction and updates balances', async () => {
    const brand = await makeUser(db.pool, 'brand', 'b1');
    const wallet = await makeAccount(db.pool, 'brand_wallet', brand);
    const cash = await makeAccount(db.pool, 'platform_cash', null, true);
    await withTransaction(db.pool, (c) => postTransaction(c, {
      kind: 'topup', idempotencyKey: 'topup-1',
      entries: [{ accountId: cash, amountPaise: -500000n }, { accountId: wallet, amountPaise: 500000n }],
    }));
    expect(await balance(wallet)).toBe(500000n);
    expect(await balance(cash)).toBe(-500000n);
  });

  it('rejects an unbalanced transaction at the database even if the helper is bypassed', async () => {
    const brand = await makeUser(db.pool, 'brand', 'b2');
    const wallet = await makeAccount(db.pool, 'brand_wallet', brand);
    const cash = await makeAccount(db.pool, 'platform_cash', null, true);
    const c = await db.pool.connect();
    try {
      await c.query('begin');
      const t = await c.query(`insert into ledger_transactions (kind, idempotency_key) values ('topup', 'raw-unbalanced') returning id`);
      await c.query('insert into ledger_entries (transaction_id, account_id, amount_paise) values ($1, $2, 1000)', [t.rows[0].id, wallet]);
      await c.query('insert into ledger_entries (transaction_id, account_id, amount_paise) values ($1, $2, -900)', [t.rows[0].id, cash]);
      await expect(c.query('commit')).rejects.toThrow(/not balanced/);
    } finally { try { await c.query('rollback'); } catch { /* done */ } c.release(); }
    expect(await balance(wallet)).toBe(0n);
  });

  it('keeps ledger rows immutable', async () => {
    await expect(db.pool.query('update ledger_entries set amount_paise = 1')).rejects.toThrow(/immutable/);
    await expect(db.pool.query('delete from ledger_transactions')).rejects.toThrow(/immutable/);
  });

  it('never overspends a wallet under concurrent holds (50 racers, 33 fit)', async () => {
    const brand = await makeUser(db.pool, 'brand', 'b3');
    const wallet = await makeAccount(db.pool, 'brand_wallet', brand);
    const hold = await makeAccount(db.pool, 'campaign_hold', null);
    const cash = await makeAccount(db.pool, 'platform_cash', null, true);
    await withTransaction(db.pool, (c) => postTransaction(c, {
      kind: 'topup', idempotencyKey: 'seed-b3',
      entries: [{ accountId: cash, amountPaise: -10000n }, { accountId: wallet, amountPaise: 10000n }],
    }));
    const results = await Promise.allSettled(Array.from({ length: 50 }, (_, i) =>
      withTransaction(db.pool, (c) => postTransaction(c, {
        kind: 'campaign_hold', idempotencyKey: `hold-b3-${i}`,
        entries: [{ accountId: wallet, amountPaise: -300n }, { accountId: hold, amountPaise: 300n }],
      }))));
    const ok = results.filter((r) => r.status === 'fulfilled').length;
    const failed = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(ok).toBe(33);
    expect(failed.every((f) => f.reason instanceof InsufficientFunds)).toBe(true);
    expect(await balance(wallet)).toBe(100n);
    expect(await balance(hold)).toBe(9900n);
  });

  it('is idempotent: the same key posted 20 times at once creates one transaction', async () => {
    const brand = await makeUser(db.pool, 'brand', 'b4');
    const wallet = await makeAccount(db.pool, 'brand_wallet', brand);
    const cash = await makeAccount(db.pool, 'platform_cash', null, true);
    const results = await Promise.all(Array.from({ length: 20 }, () =>
      withTransaction(db.pool, (c) => postTransaction(c, {
        kind: 'topup', idempotencyKey: 'razorpay-pay_ABC123',
        entries: [{ accountId: cash, amountPaise: -7700n }, { accountId: wallet, amountPaise: 7700n }],
      }))));
    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(await balance(wallet)).toBe(7700n);
  });

  it('keeps the whole ledger at zero', async () => {
    const r = await db.pool.query('select coalesce(sum(balance_paise), 0) s from accounts');
    expect(BigInt(r.rows[0].s)).toBe(0n);
    const e = await db.pool.query('select coalesce(sum(amount_paise), 0) s from ledger_entries');
    expect(BigInt(e.rows[0].s)).toBe(0n);
  });
});

describe('business rules enforced by the database', () => {
  it('allows only one active assignee per task (30 racers)', async () => {
    const brand = await makeUser(db.pool, 'brand', 'rb');
    const plan = (await db.pool.query(`insert into plans (name, price_paise, validity_months, campaign_limit) values ('Growth', 9900, 12, 20) returning id`)).rows[0].id;
    const sub = (await db.pool.query(`insert into subscriptions (brand_id, plan_id, expires_at) values ($1, $2, now() + interval '12 months') returning id`, [brand, plan])).rows[0].id;
    const camp = (await db.pool.query(`insert into campaigns (brand_id, subscription_id, title, target_url, views_target, budget_paise) values ($1, $2, 'c', 'https://example.test', 1000, 1000) returning id`, [brand, sub])).rows[0].id;
    const task = (await db.pool.query(`insert into tasks (campaign_id, views_target, reward_paise, deadline_at) values ($1, 1000, 500, now() + interval '7 days') returning id`, [camp])).rows[0].id;
    const creators = await Promise.all(Array.from({ length: 30 }, (_, i) => makeUser(db.pool, 'creator', `c${i}`)));
    const res = await Promise.allSettled(creators.map((cr) =>
      db.pool.query(`insert into task_assignments (task_id, creator_id) values ($1, $2)`, [task, cr])));
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    await db.pool.query(`update task_assignments set status = 'cancelled' where task_id = $1`, [task]);
    const again = await Promise.allSettled(creators.slice(0, 5).map((cr) =>
      db.pool.query(`insert into task_assignments (task_id, creator_id) values ($1, $2)`, [task, cr])));
    expect(again.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('allows one open redemption per user, and a new one after it is closed', async () => {
    const creator = await makeUser(db.pool, 'creator', 'rd');
    const res = await Promise.allSettled(Array.from({ length: 20 }, () =>
      db.pool.query(`insert into redemption_requests (user_id, amount_paise) values ($1, 60000)`, [creator])));
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    await db.pool.query(`update redemption_requests set status = 'paid' where user_id = $1`, [creator]);
    await expect(db.pool.query(`insert into redemption_requests (user_id, amount_paise) values ($1, 60000)`, [creator])).resolves.toBeTruthy();
  });

  it('allows only one active plan per brand', async () => {
    const brand = await makeUser(db.pool, 'brand', 'sp');
    const plan = (await db.pool.query(`insert into plans (name, price_paise, validity_months, campaign_limit) values ('Starter', 4900, 6, 5) returning id`)).rows[0].id;
    const insert = () => db.pool.query(`insert into subscriptions (brand_id, plan_id, expires_at) values ($1, $2, now() + interval '6 months')`, [brand, plan]);
    const res = await Promise.allSettled([insert(), insert(), insert()]);
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });
});
