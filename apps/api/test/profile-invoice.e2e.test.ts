import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import { hashPassword } from '@rj/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
process.env.SHOW_EMAIL_CODES = 'true';

let app: NestFastifyApplication; let db: TestDb;
const pw = 'Sup3rSecret99';
const cookieOf = (res: { headers: Record<string, unknown> }) => String(([] as string[]).concat(res.headers['set-cookie'] as string[])[0]).split(';')[0];
let admin = '', brand = '', creator = '';

async function mk(kind: 'brand' | 'creator', email: string, extra: object) {
  const reg = await app.inject({ method: 'POST', url: `/auth/register/${kind}`, payload: { acceptTerms: true, email, password: pw, displayName: 'Test User', ...extra } });
  await app.inject({ method: 'POST', url: '/auth/verify-email', payload: { email: email, code: reg.json().testCode } });
  await app.inject({ method: 'POST', url: `/admin/users/${reg.json().id}/decision`, headers: { cookie: admin }, payload: { decision: 'approve' } });
  return cookieOf(await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password: pw } }));
}
beforeAll(async () => {
  db = await createTestDb();
  process.env.DATABASE_URL = db.url; process.env.FAKE_GATEWAY_SECRET = 'e2e-secret'; delete process.env.RAZORPAY_KEY_ID;
  const { createApp } = await import('../src/bootstrap');
  app = await createApp(); await app.init(); await app.getHttpAdapter().getInstance().ready();
  await db.pool.query(`insert into users (email, password_hash, role, status, display_name) values ('admin@rj.test', $1, 'admin', 'approved', 'Admin')`, [await hashPassword(pw)]);
  admin = cookieOf(await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'admin@rj.test', password: pw } }));
  brand = await mk('brand', 'b@rj.test', { businessName: 'B Co', gstin: '29ABCDE1234F1Z5' });
  creator = await mk('creator', 'c@rj.test', { city: 'Pune' });
}, 60_000);
afterAll(async () => { await app?.close(); await db?.drop(); });

describe('profile over HTTP', () => {
  it('reads and updates the own profile, and refuses unknown fields', async () => {
    expect((await app.inject({ url: '/me/profile' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/me/profile', headers: { cookie: admin } })).statusCode).toBe(403);
    const put = await app.inject({ method: 'PUT', url: '/me/profile', headers: { cookie: creator }, payload: { city: 'Delhi', channels: [{ platform: 'Instagram', url: 'https://instagram.com/x', followers: 5000 }] } });
    expect(put.statusCode).toBe(204);
    const got = (await app.inject({ url: '/me/profile', headers: { cookie: creator } })).json();
    expect(got).toMatchObject({ role: 'creator', city: 'Delhi' });
    expect(got.channels).toHaveLength(1);
    const bad = await app.inject({ method: 'PUT', url: '/me/profile', headers: { cookie: creator }, payload: { status: 'approved', profileStrength: 100 } });
    expect(bad.statusCode).toBe(400);
  });
  it('rejects a bad GSTIN with a plain message', async () => {
    const r = await app.inject({ method: 'PUT', url: '/me/profile', headers: { cookie: brand }, payload: { gstin: '123' } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('bad_gstin');
  });
});

describe('invoices over HTTP', () => {
  it('shows an invoice after a payment, only to its brand or an admin, and exports CSV to admin only', async () => {
    const plans = (await app.inject({ url: '/plans' })).json().plans as { id: string; name: string }[];
    const o = (await app.inject({ method: 'POST', url: '/brand/plan/purchase', headers: { cookie: brand }, payload: { planId: plans.find((p) => p.name === 'Growth')!.id } })).json();
    expect((await app.inject({ method: 'POST', url: '/brand/payments/dev-confirm', headers: { cookie: brand }, payload: { orderId: o.gatewayOrderId } })).statusCode).toBe(200);
    const list = (await app.inject({ url: '/brand/invoices', headers: { cookie: brand } })).json();
    expect(list).toHaveLength(1);
    const id = list[0].id;
    expect((await app.inject({ url: `/invoices/${id}`, headers: { cookie: brand } })).json().invoiceNo).toBe(list[0].invoiceNo);
    expect((await app.inject({ url: `/invoices/${id}`, headers: { cookie: admin } })).statusCode).toBe(200);
    const other = await mk('brand', 'b2@rj.test', { businessName: 'Other' });
    expect((await app.inject({ url: `/invoices/${id}`, headers: { cookie: other } })).statusCode).toBe(403);
    expect((await app.inject({ url: `/invoices/${id}`, headers: { cookie: creator } })).statusCode).toBe(403);
    const csv = await app.inject({ url: '/admin/invoices.csv', headers: { cookie: admin } });
    expect(csv.statusCode).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body).toContain(list[0].invoiceNo);
    expect((await app.inject({ url: '/admin/invoices.csv', headers: { cookie: brand } })).statusCode).toBe(403);
  });
});
