import 'reflect-metadata';
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import { hashPassword } from '@rj/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
process.env.SHOW_EMAIL_CODES = 'true';

let app: NestFastifyApplication;
let db: TestDb;
const pw = 'Sup3rSecret99';
const SECRET = 'e2e-secret';
const sig = (d: string) => createHmac('sha256', SECRET).update(d).digest('hex');
const cookieOf = (res: { headers: Record<string, unknown> }) => String(([] as string[]).concat(res.headers['set-cookie'] as string[])[0]).split(';')[0];
let admin = '', brand = '', creator = '', creatorId = '';

async function signup(kind: 'brand' | 'creator', email: string, extra = {}) {
  const reg = await app.inject({ method: 'POST', url: `/auth/register/${kind}`, payload: { acceptTerms: true, email, password: pw, displayName: kind, ...extra } });
  await app.inject({ method: 'POST', url: '/auth/verify-email', payload: { email: email, code: reg.json().testCode } });
  await app.inject({ method: 'POST', url: `/admin/users/${reg.json().id}/decision`, headers: { cookie: admin }, payload: { decision: 'approve' } });
  const c = cookieOf(await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password: pw } }));
  return { cookie: c, id: reg.json().id as string };
}

beforeAll(async () => {
  db = await createTestDb();
  process.env.DATABASE_URL = db.url;
  process.env.FAKE_GATEWAY_SECRET = SECRET;
  process.env.TRACKER_PUBLIC_URL = 'https://go.example.test';
  delete process.env.RAZORPAY_KEY_ID;
  const { createApp } = await import('../src/bootstrap');
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  await db.pool.query(`insert into users (email, password_hash, role, status, display_name) values ('admin@rj.test', $1, 'admin', 'approved', 'Admin')`, [await hashPassword(pw)]);
  admin = cookieOf(await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'admin@rj.test', password: pw } }));
  brand = (await signup('brand', 'b@rj.test', { businessName: 'Acme' })).cookie;
  const c = await signup('creator', 'c@rj.test', { niches: ['jobs'] });
  creator = c.cookie; creatorId = c.id;
  const plans = (await app.inject({ url: '/plans' })).json().plans as { id: string; name: string }[];
  const o = (await app.inject({ method: 'POST', url: '/brand/plan/purchase', headers: { cookie: brand }, payload: { planId: plans.find((p) => p.name === 'Growth')!.id } })).json();
  await app.inject({ method: 'POST', url: '/brand/payments/confirm', headers: { cookie: brand }, payload: { orderId: o.gatewayOrderId, paymentId: 'pay_1', signature: sig(`${o.gatewayOrderId}|pay_1`) } });
}, 60_000);
afterAll(async () => { await app?.close(); await db?.drop(); });

describe('campaign to creator task over HTTP', () => {
  it('runs the whole path', async () => {
    const low = await app.inject({ url: '/brand/offer-check?views=3000&budget=1000', headers: { cookie: brand } });
    expect(low.json()).toEqual({ minViews: 500, viewsOk: true, offerOk: false, tier: 'low' });
    const fine = await app.inject({ url: '/brand/offer-check?views=3000&budget=45000', headers: { cookie: brand } });
    expect(fine.json().offerOk).toBe(true);
    expect(JSON.stringify(fine.json())).not.toMatch(/Paise/);

    const created = await app.inject({ method: 'POST', url: '/brand/campaigns', headers: { cookie: brand }, payload: { title: 'Hiring', targetUrl: 'https://acme.test/jobs', category: 'jobs', viewsTarget: 3000, budgetPaise: 45000 } });
    expect(created.statusCode).toBe(201);
    const id = created.json().id as string;

    // roles are enforced
    expect((await app.inject({ url: '/admin/campaigns', headers: { cookie: brand } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/brand/campaigns', headers: { cookie: creator }, payload: {} })).statusCode).toBe(403);

    const pending = (await app.inject({ url: '/admin/campaigns', headers: { cookie: admin } })).json();
    expect(pending.map((p: { id: string }) => p.id)).toContain(id);

    const dl = new Date(Date.now() + 10 * 86400_000).toISOString();
    const ok = await app.inject({ method: 'POST', url: `/admin/campaigns/${id}/decision`, headers: { cookie: admin }, payload: { decision: 'approve', rewardPaise: 30000, deadlineAt: dl } });
    expect(ok.statusCode).toBe(204);

    const tasks = (await app.inject({ url: '/admin/tasks', headers: { cookie: admin } })).json();
    const task = tasks.find((t: { campaignId: string }) => t.campaignId === id);
    const sug = (await app.inject({ url: '/admin/tasks/suggestions', headers: { cookie: admin } })).json();
    expect(sug.find((s: { taskId: string }) => s.taskId === task.id).creatorId).toBe(creatorId);

    const a = await app.inject({ method: 'POST', url: `/admin/tasks/${task.id}/assign`, headers: { cookie: admin }, payload: { creatorId } });
    expect(a.statusCode).toBe(200);
    const again = await app.inject({ method: 'POST', url: `/admin/tasks/${task.id}/assign`, headers: { cookie: admin }, payload: { creatorId } });
    expect(again.statusCode).toBe(409);

    const mine = (await app.inject({ url: '/creator/tasks', headers: { cookie: creator } })).json();
    expect(mine[0].link).toBe(`https://go.example.test/r/${a.json().code}`);
    const bc = (await app.inject({ url: '/brand/campaigns', headers: { cookie: brand } })).json();
    expect(bc[0]).toMatchObject({ status: 'live', task: { status: 'assigned', eligibleViews: 0 } });
  });
});
