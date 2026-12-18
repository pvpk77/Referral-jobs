import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createTestDb, type TestDb } from '@rj/db/testing';
import { buildTracker } from '../src/server.js';

let db: TestDb;
let app: ReturnType<typeof buildTracker>;
let trackerPool: pg.Pool;

beforeAll(async () => {
  db = await createTestDb();
  const u = (await db.pool.query(`insert into users (role, email, password_hash, display_name, status) values ('brand','b@x.test','x','B','approved') returning id`)).rows[0].id;
  const cr = (await db.pool.query(`insert into users (role, email, password_hash, display_name, status) values ('creator','c@x.test','x','C','approved') returning id`)).rows[0].id;
  const plan = (await db.pool.query(`select id from plans limit 1`)).rows[0].id;
  const sub = (await db.pool.query(`insert into subscriptions (brand_id, plan_id, expires_at) values ($1,$2, now() + interval '1 year') returning id`, [u, plan])).rows[0].id;
  const camp = (await db.pool.query(`insert into campaigns (brand_id, subscription_id, title, target_url, views_target, budget_paise, status) values ($1,$2,'T','https://acme.test/landing',500,5000,'live') returning id`, [u, sub])).rows[0].id;
  const task = (await db.pool.query(`insert into tasks (campaign_id, views_target, reward_paise, deadline_at, status) values ($1,500,4000, now() + interval '7 days','assigned') returning id`, [camp])).rows[0].id;
  const a = (await db.pool.query(`insert into task_assignments (task_id, creator_id) values ($1,$2) returning id`, [task, cr])).rows[0].id;
  await db.pool.query(`insert into tracking_links (assignment_id, code) values ($1, 'abc12345')`, [a]);
  trackerPool = new pg.Pool({ connectionString: db.url });
  app = buildTracker(trackerPool);
  await app.ready();
}, 60_000);
afterAll(async () => { await app?.close(); await trackerPool?.end(); await db?.drop(); });

describe('tracker', () => {
  it('redirects and counts a real visitor once', async () => {
    const h = { 'user-agent': 'Mozilla/5.0 Safari', 'cf-ipcountry': 'IN', 'x-forwarded-for': '49.1.2.3' };
    const r1 = await app.inject({ url: '/r/abc12345', headers: h });
    expect(r1.statusCode).toBe(302);
    expect(r1.headers.location).toBe('https://acme.test/landing');
    await app.inject({ url: '/r/abc12345', headers: h });
    expect((await db.pool.query('select eligible_views from tasks')).rows[0].eligible_views).toBe(1);
    expect((await db.pool.query('select count(*)::int as n from view_events')).rows[0].n).toBe(2);
  });
  it('still redirects bots but does not count them; unknown codes 404', async () => {
    const r = await app.inject({ url: '/r/abc12345', headers: { 'user-agent': 'Googlebot/2.1', 'x-forwarded-for': '66.1.1.1' } });
    expect(r.statusCode).toBe(302);
    expect((await db.pool.query('select eligible_views from tasks')).rows[0].eligible_views).toBe(1);
    expect((await app.inject({ url: '/r/nope' })).statusCode).toBe(404);
  });
});
