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
let cookie = '';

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
  const admin = cookieOf(await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'admin@rj.test', password: pw } }));
  const reg = await app.inject({ method: 'POST', url: '/auth/register/brand', payload: { acceptTerms: true, email: 'b@rj.test', password: pw, displayName: 'B', businessName: 'B Co' } });
  await app.inject({ method: 'POST', url: '/auth/verify-email', payload: { email: 'b@rj.test', code: reg.json().testCode } });
  await app.inject({ method: 'POST', url: `/admin/users/${reg.json().id}/decision`, headers: { cookie: admin }, payload: { decision: 'approve' } });
  cookie = cookieOf(await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'b@rj.test', password: pw } }));
}, 60_000);
afterAll(async () => { await app?.close(); await db?.drop(); });

describe('billing over HTTP', () => {
  it('lists plans publicly, wallet needs a brand session', async () => {
    const p = await app.inject({ url: '/plans' });
    expect(p.statusCode).toBe(200);
    expect(p.json().plans).toHaveLength(3);
    expect((await app.inject({ url: '/brand/wallet' })).statusCode).toBe(401);
  });

  it('buy a plan: order, forged confirm fails, real confirm credits the wallet', async () => {
    const plans = (await app.inject({ url: '/plans' })).json().plans as { id: string; name: string }[];
    const growth = plans.find((x) => x.name === 'Growth')!;
    const o = await app.inject({ method: 'POST', url: '/brand/plan/purchase', headers: { cookie }, payload: { planId: growth.id } });
    expect(o.statusCode).toBe(200);
    const { gatewayOrderId } = o.json();
    const bad = await app.inject({ method: 'POST', url: '/brand/payments/confirm', headers: { cookie }, payload: { orderId: gatewayOrderId, paymentId: 'pay_x', signature: 'bad' } });
    expect(bad.statusCode).toBe(400);
    const ok = await app.inject({ method: 'POST', url: '/brand/payments/confirm', headers: { cookie }, payload: { orderId: gatewayOrderId, paymentId: 'pay_x', signature: sig(`${gatewayOrderId}|pay_x`) } });
    expect(ok.json().status).toBe('paid');
    const w = (await app.inject({ url: '/brand/wallet', headers: { cookie } })).json();
    expect(w.balancePaise).toBe(499900);
    expect(w.subscription.plan).toBe('Growth');
  });

  it('razorpay webhook uses the raw body signature', async () => {
    const o = (await app.inject({ method: 'POST', url: '/brand/topup', headers: { cookie }, payload: { amountPaise: 50000 } })).json();
    const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_w', order_id: o.gatewayOrderId, amount: 50000 } } } });
    const bad = await app.inject({ method: 'POST', url: '/webhooks/razorpay', headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'nope' }, payload: body });
    expect(bad.statusCode).toBe(401);
    const good = await app.inject({ method: 'POST', url: '/webhooks/razorpay', headers: { 'content-type': 'application/json', 'x-razorpay-signature': sig(body) }, payload: body });
    expect(good.statusCode).toBe(200);
    const w = (await app.inject({ url: '/brand/wallet', headers: { cookie } })).json();
    expect(w.balancePaise).toBe(549900);
  });
});
