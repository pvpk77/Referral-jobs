import 'reflect-metadata';
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import { hashPassword, recordClick } from '@rj/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
process.env.SHOW_EMAIL_CODES = 'true';

let app: NestFastifyApplication;
let db: TestDb;
const pw = 'Sup3rSecret99';
const SECRET = 'e2e-secret';
const sig = (d: string) => createHmac('sha256', SECRET).update(d).digest('hex');
const cookieOf = (res: { headers: Record<string, unknown> }) => String(([] as string[]).concat(res.headers['set-cookie'] as string[])[0]).split(';')[0];
let admin = '', brand = '', creator = '';
let taskId = '', linkCode = '', campaignId = '';
const get = (url: string, cookie: string) => app.inject({ url, headers: { cookie } });
const post = (url: string, cookie: string, payload: unknown = {}) => app.inject({ method: 'POST', url, headers: { cookie }, payload: payload as object });

async function signup(kind: 'brand' | 'creator', email: string, extra = {}) {
  const reg = await app.inject({ method: 'POST', url: `/auth/register/${kind}`, payload: { acceptTerms: true, email, password: pw, displayName: kind === 'creator' ? 'Asha Kumar' : 'Acme', ...extra } });
  await app.inject({ method: 'POST', url: '/auth/verify-email', payload: { email: email, code: reg.json().testCode } });
  await post(`/admin/users/${reg.json().id}/decision`, admin, { decision: 'approve' });
  return cookieOf(await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password: pw } }));
}

beforeAll(async () => {
  db = await createTestDb();
  process.env.DATABASE_URL = db.url;
  process.env.FAKE_GATEWAY_SECRET = SECRET;
  delete process.env.RAZORPAY_KEY_ID;
  const { createApp } = await import('../src/bootstrap');
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  await db.pool.query(`insert into users (email, password_hash, role, status, display_name) values ('admin@rj.test', $1, 'admin', 'approved', 'Admin')`, [await hashPassword(pw)]);
  admin = cookieOf(await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'admin@rj.test', password: pw } }));
  brand = await signup('brand', 'b@rj.test', { businessName: 'Acme' });
  creator = await signup('creator', 'c@rj.test', { niches: ['jobs'] });
  const plans = (await app.inject({ url: '/plans' })).json().plans as { id: string; name: string }[];
  const o = (await post('/brand/plan/purchase', brand, { planId: plans.find((p) => p.name === 'Growth')!.id })).json();
  await post('/brand/payments/confirm', brand, { orderId: o.gatewayOrderId, paymentId: 'pay_1', signature: sig(`${o.gatewayOrderId}|pay_1`) });
  campaignId = (await post('/brand/campaigns', brand, { title: 'Hiring', targetUrl: 'https://acme.test/jobs', category: 'jobs', viewsTarget: 500, budgetPaise: 5000 })).json().id;
  await post(`/admin/campaigns/${campaignId}/decision`, admin, { decision: 'approve', rewardPaise: 4000, deadlineAt: new Date(Date.now() + 7 * 86400_000).toISOString() });
  const tasks = (await get('/admin/tasks', admin)).json();
  taskId = tasks.find((t: { campaignId: string }) => t.campaignId === campaignId).id;
  const cid = (await db.pool.query(`select id from users where email = 'c@rj.test'`)).rows[0].id;
  linkCode = (await post(`/admin/tasks/${taskId}/assign`, admin, { creatorId: cid })).json().code;
}, 90_000);
afterAll(async () => { await app?.close(); await db?.drop(); });

describe('views to money over HTTP', () => {
  it('stats are visible to the right people only', async () => {
    for (let i = 0; i < 500; i++) await recordClick(db.pool, linkCode, { ip: `10.1.${Math.floor(i / 250)}.${i % 250}`, userAgent: `Mozilla/5.0 Phone${i} Safari`, country: 'IN' });
    await recordClick(db.pool, linkCode, { ip: '9.9.9.9', userAgent: 'Googlebot', country: 'IN' });
    const mine = (await get(`/creator/tasks/${taskId}/stats`, creator)).json();
    expect(mine).toMatchObject({ clicks: 501, totalViews: 500, eligibleViews: 500 });
    const brandView = (await get(`/brand/campaigns/${campaignId}/stats`, brand)).json();
    expect(brandView.eligibleViews).toBe(500);
    const other = await signup('creator', 'other@rj.test');
    expect((await get(`/creator/tasks/${taskId}/stats`, other)).statusCode).toBe(403);
    expect((await get('/admin/claims', brand)).statusCode).toBe(403);
  }, 60_000);

  it('claim, approve, earnings, leaderboard', async () => {
    const mine = (await get('/creator/tasks', creator)).json();
    expect(mine[0]).toMatchObject({ status: 'target_reached', progressPct: 100 });
    const claim = await post(`/creator/tasks/${taskId}/claim`, creator);
    expect(claim.statusCode).toBe(201);
    const q = (await get('/admin/claims', admin)).json();
    expect(q[0].quote).toMatchObject({ rewardPaise: 4000, marginPaise: 1000 });
    const d = await post(`/admin/claims/${claim.json().id}/decision`, admin, { decision: 'approve' });
    expect(d.json().result).toMatchObject({ deliveryPct: 100, rewardPaise: 4000 });
    const e = (await get('/creator/earnings', creator)).json();
    expect(e).toMatchObject({ availablePaise: 4000, paidPaise: 0, reliabilityScore: 73 });
    const lb = (await get('/creator/leaderboard', creator)).json();
    expect(lb.top[0]).toMatchObject({ name: 'Asha K.', earnedPaise: 4000, isMe: true });
  });

  it('payout details are stored masked, and redemptions respect the window', async () => {
    expect((await app.inject({ method: 'PUT', url: '/me/payout-details', headers: { cookie: creator }, payload: { method: 'upi', upiId: 'asha@okbank' } })).statusCode).toBe(204);
    expect((await get('/me/payout-details', creator)).json()).toMatchObject({ method: 'upi', upiId: 'as***@okbank' });
    const r = (await get('/me/redemptions', creator)).json();
    expect(typeof r.windowOpen).toBe('boolean');
    if (!r.windowOpen) expect((await post('/me/redemptions', creator, { amountPaise: 50000 })).json().error).toBe('window_closed');
  });

  it('support tickets work between a creator and admin', async () => {
    const t = (await post('/support/tickets', creator, { subject: 'Question', body: 'When is payout?' })).json();
    expect((await get('/support/tickets?status=open', admin)).json()).toHaveLength(1);
    expect((await post(`/support/tickets/${t.id}/reply`, admin, { body: 'On the 25th.' })).statusCode).toBe(204);
    const full = (await get(`/support/tickets/${t.id}`, creator)).json();
    expect(full).toMatchObject({ status: 'answered' });
    expect(full.messages).toHaveLength(2);
  });

  it('admin overview, report, csv and settings with an audit trail', async () => {
    const o = (await get('/admin/overview', admin)).json();
    expect(o.money.platformRevenuePaise).toBe(1000);
    expect(o.waiting.tickets).toBe(0); // the ticket was already answered
    const rep = (await get('/admin/reports/monthly', admin)).json();
    expect(rep.claims.rewardsCreditedPaise).toBe(4000);
    expect(rep.traffic.eligible).toBe(500);
    const csv = await get('/admin/payouts/batch.csv', admin);
    expect(String(csv.headers['content-type'])).toContain('text/csv');
    expect(csv.body.split('\n')[0]).toBe('request_id,name,method,account_or_upi,ifsc,amount_inr');
    const noReason = await app.inject({ method: 'PUT', url: '/admin/settings/min_creator_redemption_paise', headers: { cookie: admin }, payload: { value: 100000 } });
    expect(noReason.statusCode).toBe(400);
    const ok = await app.inject({ method: 'PUT', url: '/admin/settings/min_creator_redemption_paise', headers: { cookie: admin }, payload: { value: 100000, reason: 'Client asked for ₹1000 minimum' } });
    expect(ok.statusCode).toBe(204);
    const audit = (await get('/admin/audit?entity=setting', admin)).json();
    expect(audit[0]).toMatchObject({ action: 'setting.update', entityId: 'min_creator_redemption_paise', before: 50000, after: 100000 });
    expect((await app.inject({ method: 'PUT', url: '/admin/settings/visitor_salt', headers: { cookie: admin }, payload: { value: 1, reason: 'x' } })).statusCode).toBe(400);
  });

  it('suspending an account ends its session at once', async () => {
    const uid = (await db.pool.query(`select id from users where email = 'other@rj.test'`)).rows[0].id;
    const c = await signup('creator', 'victim@rj.test');
    const vid = (await db.pool.query(`select id from users where email = 'victim@rj.test'`)).rows[0].id;
    expect((await get('/auth/me', c)).statusCode).toBe(200);
    expect((await post(`/admin/users/${vid}/suspend`, admin, { reason: 'Fake followers' })).statusCode).toBe(204);
    expect((await get('/auth/me', c)).statusCode).toBe(401);
    void uid;
  });

  it('jobs endpoint runs and is repeatable', async () => {
    const a = (await post('/admin/jobs/run', admin)).json();
    expect(a.skipped).toBe(false);
    expect((await post('/admin/jobs/run', admin)).json().skipped).toBe(false);
  });
});
