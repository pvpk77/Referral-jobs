import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createTestDb } from '@rj/db/testing';
import { hashPassword } from '@rj/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

let app: NestFastifyApplication; let pool: pg.Pool; let cleanup: () => Promise<void>;
const pw = 'Sup3rSecret99';
const cookieOf = (res: { headers: Record<string, unknown> }) => String(([] as string[]).concat(res.headers['set-cookie'] as string[])[0]).split(';')[0];
const cookies: Record<string, string> = {};
let rate: { reset(): void };
const table: { method: string; path: string }[] = [];

async function addUser(email: string, role: string) {
  await pool.query(`insert into users (email, password_hash, role, status, display_name) values ($1, $2, $3, 'approved', $4)`, [email, await hashPassword(pw), role, `${role} user`]);
  const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, password: pw } });
  cookies[role] = cookieOf(res);
}

beforeAll(async () => {
  const db = await createTestDb(); pool = db.pool; cleanup = db.drop;
  process.env.DATABASE_URL = db.url;
  ({ rate } = await import('../src/ratelimit'));
  const { createApp } = await import('../src/bootstrap');
  app = await createApp();
  // record every route as it is registered, so the sweep always covers the real table
  app.getHttpAdapter().getInstance().addHook('onRoute', (o) => { for (const m of ([] as string[]).concat(o.method as string | string[])) if (m !== 'HEAD' && m !== 'OPTIONS') table.push({ method: m, path: o.url }); });
  await app.init(); await app.getHttpAdapter().getInstance().ready();
  await addUser('admin@rj.test', 'admin'); await addUser('brand@rj.test', 'brand'); await addUser('creator@rj.test', 'creator');
});
afterAll(async () => { await app?.close(); await cleanup?.(); });
beforeEach(() => { delete process.env.RATE_LIMIT; rate.reset(); });

const PUBLIC = new Set(['GET /health', 'GET /plans', 'GET /config', 'POST /auth/register/creator', 'POST /auth/register/brand', 'POST /auth/login', 'POST /auth/forgot', 'POST /auth/reset', 'GET /auth/session', 'POST /auth/verify-email', 'POST /auth/resend-code', 'GET /media/:key', 'POST /webhooks/razorpay']);

const routes = () => table;
const fill = (p: string) => p.replace(/:[A-Za-z]+/g, '00000000-0000-0000-0000-000000000000');

describe('every route is protected the way its path says', () => {
  it('finds the full route table', () => { expect(routes().length).toBeGreaterThan(50); });
  it('signed-out visitors get 401 everywhere except the short public list', async () => {
    const bad: string[] = [];
    for (const r of routes()) {
      if (PUBLIC.has(`${r.method} ${r.path}`)) continue;
      const res = await app.inject({ method: r.method as 'GET', url: fill(r.path) });
      if (res.statusCode !== 401) bad.push(`${r.method} ${r.path} -> ${res.statusCode}`);
    }
    expect(bad).toEqual([]);
  });
  it('/admin, /brand and /creator routes refuse every other role with 403', async () => {
    const bad: string[] = [];
    for (const r of routes()) {
      const area = r.path.split('/')[1];
      if (!['admin', 'brand', 'creator'].includes(area!)) continue;
      for (const role of ['admin', 'brand', 'creator'].filter((x) => x !== area)) {
        const res = await app.inject({ method: r.method as 'GET', url: fill(r.path), headers: { cookie: cookies[role]! } });
        if (res.statusCode !== 403) bad.push(`${role} on ${r.method} ${r.path} -> ${res.statusCode}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it('the public list has not grown by accident', () => {
    const open = routes().filter((r) => PUBLIC.has(`${r.method} ${r.path}`)).length;
    expect(open).toBe(PUBLIC.size);
  });
});

describe('links people can click must be http or https', () => {
  const creator = { email: 'x@rj.test', password: pw, displayName: 'X Creator', niches: ['tech'] };
  it('rejects javascript: and data: addresses in channels, websites and campaign targets', async () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'ftp://example.com/x']) {
      expect((await app.inject({ method: 'POST', url: '/auth/register/creator', payload: { acceptTerms: true, ...creator, channels: [{ platform: 'Instagram', url: bad }] } })).statusCode).toBe(400);
      expect((await app.inject({ method: 'POST', url: '/auth/register/brand', payload: { acceptTerms: true, email: 'b@rj.test', password: pw, displayName: 'B', businessName: 'B Co', website: bad } })).statusCode).toBe(400);
      expect((await app.inject({ method: 'POST', url: '/brand/campaigns', headers: { cookie: cookies.brand! }, payload: { title: 'T', targetUrl: bad, viewsTarget: 1000, budgetPaise: 50000 } })).statusCode).toBe(400);
    }
    expect((await app.inject({ method: 'POST', url: '/auth/register/creator', payload: { acceptTerms: true, ...creator, channels: [{ platform: 'Instagram', url: 'https://instagram.com/x' }] } })).statusCode).toBe(201);
  });
});

describe('password reset over HTTP', () => {
  it('forgot answers 204 for known and unknown emails alike', async () => {
    expect((await app.inject({ method: 'POST', url: '/auth/forgot', payload: { email: 'nobody@rj.test' } })).statusCode).toBe(204);
    expect((await app.inject({ method: 'POST', url: '/auth/forgot', payload: { email: 'creator@rj.test' } })).statusCode).toBe(204);
  });
  it('the emailed link sets a new password, ends old sessions, and cannot be reused', async () => {
    const token = (await pool.query(`select data->>'token' as t from notifications where template = 'auth.reset' order by id desc limit 1`)).rows[0].t as string;
    const fresh = 'Br4ndNewPass77';
    const r = await app.inject({ method: 'POST', url: '/auth/reset', payload: { token, password: fresh } });
    expect(r.statusCode).toBe(204);
    expect((await app.inject({ url: '/auth/me', headers: { cookie: cookies.creator! } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'creator@rj.test', password: pw } })).statusCode).toBe(401);
    const again = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'creator@rj.test', password: fresh } });
    expect(again.statusCode).toBe(200); cookies.creator = cookieOf(again);
    const reuse = await app.inject({ method: 'POST', url: '/auth/reset', payload: { token, password: 'Another55Pass99' } });
    expect(reuse.statusCode).toBe(400); expect(reuse.json().error).toBe('invalid_reset_link');
  });
  it('signed-in people can change their password and keep their session', async () => {
    const bad = await app.inject({ method: 'POST', url: '/auth/password', headers: { cookie: cookies.brand! }, payload: { currentPassword: 'nope-nope-1', newPassword: 'Changed1234pass' } });
    expect(bad.statusCode).toBe(400);
    const ok = await app.inject({ method: 'POST', url: '/auth/password', headers: { cookie: cookies.brand! }, payload: { currentPassword: pw, newPassword: 'Changed1234pass' } });
    expect(ok.statusCode).toBe(204);
    expect((await app.inject({ url: '/auth/me', headers: { cookie: cookies.brand! } })).statusCode).toBe(200);
  });
});

describe('rate limits', () => {
  it('lock out repeated wrong passwords for one email, then allow a right one after success resets nothing early', async () => {
    process.env.RATE_LIMIT = 'on';
    const codes: number[] = [];
    for (let i = 0; i < 10; i++) codes.push((await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'admin@rj.test', password: 'wrong-password-1' } })).statusCode);
    expect(codes.slice(0, 8).every((c) => c === 401)).toBe(true);
    expect(codes[8]).toBe(429);
    const locked = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'admin@rj.test', password: pw } });
    expect(locked.statusCode).toBe(429);
    expect(locked.json().error).toBe('too_many_requests');
  });
  it('caps reset emails per visitor', async () => {
    process.env.RATE_LIMIT = 'on';
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await app.inject({ method: 'POST', url: '/auth/forgot', payload: { email: `u${i}@rj.test` } })).statusCode);
    expect(codes.slice(0, 5).every((c) => c === 204)).toBe(true);
    expect(codes[5]).toBe(429);
  });
});
