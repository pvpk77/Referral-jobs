import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createTestDb } from '@rj/db/testing';
import { hashPassword } from '@rj/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
process.env.SHOW_EMAIL_CODES = 'true';

let app: NestFastifyApplication;
let pool: pg.Pool;
let cleanup: () => Promise<void>;
let adminCookie = '';

const pw = 'Sup3rSecret99';
const cookieOf = (res: { headers: Record<string, unknown> }) => String(([] as string[]).concat(res.headers['set-cookie'] as string[])[0]).split(';')[0];

beforeAll(async () => {
  const db = await createTestDb();
  pool = db.pool; cleanup = db.drop;
  process.env.DATABASE_URL = db.url;
  const { createApp } = await import('../src/bootstrap');
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  await pool.query(`insert into users (email, password_hash, role, status, display_name) values ('admin@rj.test', $1, 'admin', 'approved', 'Admin')`, [await hashPassword(pw)]);
  const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'admin@rj.test', password: pw } });
  adminCookie = cookieOf(res);
});
afterAll(async () => { await app?.close(); await cleanup?.(); });

describe('auth + admin approval over HTTP', () => {
  it('health is public', async () => {
    expect((await app.inject({ url: '/health' })).statusCode).toBe(200);
  });
  it('protected routes need a session', async () => {
    expect((await app.inject({ url: '/auth/me' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/admin/users/pending' })).statusCode).toBe(401);
  });
  it('session probe answers 200 with a null user for signed-out visitors, and the user when signed in', async () => {
    const out = await app.inject({ url: '/auth/session' });
    expect(out.statusCode).toBe(200);
    expect(out.json()).toEqual({ user: null });
    const inn = await app.inject({ url: '/auth/session', headers: { cookie: adminCookie } });
    expect(inn.json().user.role).toBe('admin');
  });
  it('admin can save text settings such as the company GSTIN, and bad types are refused', async () => {
    const ok = await app.inject({ method: 'PUT', url: '/admin/settings/platform_legal_name', headers: { cookie: adminCookie }, payload: { value: 'Acme Media Pvt Ltd', reason: 'client confirmed' } });
    expect(ok.statusCode).toBeLessThan(300);
    const list = await app.inject({ url: '/admin/settings', headers: { cookie: adminCookie } });
    expect(JSON.stringify(list.json())).toContain('Acme Media Pvt Ltd');
    const bad = await app.inject({ method: 'PUT', url: '/admin/settings/platform_legal_name', headers: { cookie: adminCookie }, payload: { value: { x: 1 }, reason: 'x' } });
    expect(bad.statusCode).toBe(400);
  });
  it('validates input', async () => {
    const r = await app.inject({ method: 'POST', url: '/auth/register/creator', payload: { acceptTerms: true, email: 'nope', password: 'x' } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('invalid_input');
  });
  it('registration needs the terms accepted, and records which version', async () => {
    const body = { email: 'terms@rj.test', password: 'Passw0rd12345', displayName: 'T' };
    const no = await app.inject({ method: 'POST', url: '/auth/register/creator', payload: body });
    expect(no.statusCode).toBe(400);
    const yes = await app.inject({ method: 'POST', url: '/auth/register/creator', payload: { ...body, acceptTerms: true } });
    expect(yes.statusCode).toBe(201);
    const row = await pool.query(`select terms_accepted_at, terms_version from users where email = 'terms@rj.test'`);
    expect(row.rows[0].terms_accepted_at).not.toBeNull();
    expect(row.rows[0].terms_version).toBeTruthy();
  });
  it('creator registers, confirms the email, browses read-only until approved, then can act', async () => {
    const reg = await app.inject({ method: 'POST', url: '/auth/register/creator', payload: { acceptTerms: true, email: 'c1@rj.test', password: pw, displayName: 'Creator One', niches: ['tech'] } });
    expect(reg.statusCode).toBe(201);
    const id = reg.json().id as string;
    expect(reg.json().testCode).toMatch(/^\d{6}$/);

    const early = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'c1@rj.test', password: pw } });
    expect(early.statusCode).toBe(403);
    expect(early.json().error).toBe('email_unverified');

    const ver = await app.inject({ method: 'POST', url: '/auth/verify-email', payload: { email: 'c1@rj.test', code: reg.json().testCode } });
    expect(ver.statusCode).toBe(200);
    const pc = cookieOf(ver);
    expect((await app.inject({ url: '/auth/me', headers: { cookie: pc } })).json().user.status).toBe('pending');
    // read-only: can look and edit the profile, cannot act
    expect((await app.inject({ url: '/creator/tasks', headers: { cookie: pc } })).statusCode).toBe(200);
    const act = await app.inject({ method: 'POST', url: '/me/redemptions', headers: { cookie: pc }, payload: { amountPaise: 50000 } });
    expect(act.statusCode).toBe(403);
    expect(act.json().error).toBe('not_verified');
    expect((await app.inject({ method: 'PUT', url: '/me/profile', headers: { cookie: pc }, payload: { phone: '9876543210' } })).statusCode).toBe(204);
    const gaps = await app.inject({ url: '/me/verification', headers: { cookie: pc } });
    expect(gaps.json().missing).toContain('profile photo');
    expect((await app.inject({ method: 'POST', url: '/me/verification', headers: { cookie: pc } })).json().error).toBe('incomplete');

    const pending = await app.inject({ url: '/admin/users/pending', headers: { cookie: adminCookie } });
    expect(pending.statusCode).toBe(200);
    expect(JSON.stringify(pending.json())).toContain('c1@rj.test');

    const dec = await app.inject({ method: 'POST', url: `/admin/users/${id}/decision`, headers: { cookie: adminCookie }, payload: { decision: 'approve' } });
    expect(dec.statusCode).toBe(204);

    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'c1@rj.test', password: pw } });
    expect(login.statusCode).toBe(200);
    const cookie = cookieOf(login);
    expect(String(login.headers['set-cookie'])).toMatch(/HttpOnly/i);
    const me = await app.inject({ url: '/auth/me', headers: { cookie } });
    expect(me.json().user.role).toBe('creator');

    // creators are forbidden from admin endpoints
    expect((await app.inject({ url: '/admin/users/pending', headers: { cookie } })).statusCode).toBe(403);

    // logout revokes the session
    expect((await app.inject({ method: 'POST', url: '/auth/logout', headers: { cookie } })).statusCode).toBe(204);
    expect((await app.inject({ url: '/auth/me', headers: { cookie } })).statusCode).toBe(401);
  });
  it('rejection needs a reason; the person still signs in and sees why', async () => {
    const reg = await app.inject({ method: 'POST', url: '/auth/register/brand', payload: { acceptTerms: true, email: 'b1@rj.test', password: pw, displayName: 'Brand One', businessName: 'Acme' } });
    await app.inject({ method: 'POST', url: '/auth/verify-email', payload: { email: 'b1@rj.test', code: reg.json().testCode } });
    const id = reg.json().id as string;
    const noReason = await app.inject({ method: 'POST', url: `/admin/users/${id}/decision`, headers: { cookie: adminCookie }, payload: { decision: 'reject' } });
    expect(noReason.statusCode).toBeGreaterThanOrEqual(400);
    const ok = await app.inject({ method: 'POST', url: `/admin/users/${id}/decision`, headers: { cookie: adminCookie }, payload: { decision: 'reject', reason: 'Website not genuine' } });
    expect(ok.statusCode).toBe(204);
    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'b1@rj.test', password: pw } });
    expect(login.statusCode).toBe(200);
    expect(login.json().user).toMatchObject({ status: 'rejected', reason: 'Website not genuine' });
  });
  it('duplicate email gives 409 and bad login gives 401', async () => {
    const dup = await app.inject({ method: 'POST', url: '/auth/register/creator', payload: { acceptTerms: true, email: 'c1@rj.test', password: pw, displayName: 'X' } });
    expect(dup.statusCode).toBe(409);
    const bad = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'ghost@rj.test', password: pw } });
    expect(bad.statusCode).toBe(401);
  });
});
