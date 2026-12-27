import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import {
  DomainError, FakeGateway, adminTasks, assignTask, closeExpiredTasks, confirmCheckout, decideCampaign, decideClaim, decideUser, hashPassword,
  pendingClaims, quoteClaim, recordClick, registerBrand, registerCreator, requestClaim, startPlanPurchase, submitCampaign, taskStats, pruneViewEvents,
  type SessionUser, addPostLink, submitViewReport, decideViewReport, adminSetReportedViews, creatorPostViews, pendingViewReports,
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


const proof = async (user: SessionUser) => { const key = `${Math.random().toString(16).slice(2).padEnd(24, '0').slice(0, 24)}.webp`; await db.pool.query(`insert into uploads (key, user_id, kind, bytes) values ($1,$2,'proof',10)`, [key, user.id]); return key; };
const taskRow = async (id: string) => (await db.pool.query('select status, eligible_views, reported_views from tasks where id = $1', [id])).rows[0];

describe('post links and reported views', () => {
  it('needs a post link and a screenshot, keeps one report waiting at a time, and adds approved views to link views', async () => {
    const { task, link, creator } = await setup(1000);
    await clicks(link, 100, 50);
    const key = await proof(creator);
    expect(await code(submitViewReport(db.pool, creator, task.id, { views: 300, proofKey: key }))).toBe('no_post');
    expect(await code(addPostLink(db.pool, creator, task.id, 'not a link'))).toBe('bad_url');
    await addPostLink(db.pool, creator, task.id, 'instagram.com/reel/abc');
    expect(await code(addPostLink(db.pool, creator, task.id, 'https://instagram.com/reel/abc'))).toBe('duplicate_post');
    expect(await code(submitViewReport(db.pool, creator, task.id, { views: 300, proofKey: 'aaaaaaaaaaaaaaaaaaaaaaaa.webp' }))).toBe('no_proof');
    const r1 = await submitViewReport(db.pool, creator, task.id, { views: 300, proofKey: key });
    expect(await code(submitViewReport(db.pool, creator, task.id, { views: 400, proofKey: key }))).toBe('report_pending');
    expect((await pendingViewReports(db.pool, admin)).some((r) => r.id === r1)).toBe(true);
    await decideViewReport(db.pool, admin, r1, { decision: 'approve', views: 280 });
    expect(await taskRow(task.id)).toMatchObject({ status: 'in_progress', eligible_views: 330, reported_views: 280 });
    const pv = await creatorPostViews(db.pool, creator, task.id);
    expect(pv).toMatchObject({ linkViews: 50, reportedViews: 280 });
    expect(pv.posts[0]).toMatchObject({ platform: 'Instagram', url: 'https://instagram.com/reel/abc' });
    // A later, higher count replaces the reported part; it does not add on top.
    const r2 = await submitViewReport(db.pool, creator, task.id, { views: 980, proofKey: key });
    await decideViewReport(db.pool, admin, r2, { decision: 'approve' });
    expect(await taskRow(task.id)).toMatchObject({ status: 'target_reached', eligible_views: 1030, reported_views: 980 });
    // Admin lowers it after checking the post: the task goes back to running.
    await adminSetReportedViews(db.pool, admin, task.id, 600, 'post checked');
    expect(await taskRow(task.id)).toMatchObject({ status: 'in_progress', eligible_views: 650, reported_views: 600 });
  });

  it('rejects with a reason, and a waiting claim takes the new number', async () => {
    const { task, link, creator } = await setup(500);
    await clicks(link, 300, 20);
    await addPostLink(db.pool, creator, task.id, 'https://youtu.be/xyz');
    const key = await proof(creator);
    const r = await submitViewReport(db.pool, creator, task.id, { views: 100, proofKey: key });
    expect(await code(decideViewReport(db.pool, admin, r, { decision: 'reject' }))).toBe('reason_required');
    await decideViewReport(db.pool, admin, r, { decision: 'reject', reason: 'Screenshot does not show views' });
    expect(await taskRow(task.id)).toMatchObject({ eligible_views: 20, reported_views: 0 });
    await closeExpiredTasks(db.pool, new Date(Date.now() + 8 * 86400_000));
    expect((await taskRow(task.id)).status).toBe('claim_requested');
    await adminSetReportedViews(db.pool, admin, task.id, 400);
    const claim = (await pendingClaims(db.pool, admin)).find((c) => c.taskId === task.id)!;
    expect(claim.deliveredViews).toBe(420);
    expect(claim.quote.deliveryPct).toBe(84);
  });
});
