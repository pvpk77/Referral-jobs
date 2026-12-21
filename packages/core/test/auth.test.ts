import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import {
  DomainError, decideUser, listPendingUsers, login, logout, registerBrand, registerCreator, sendEmailCode, userFromToken, verifyEmailCode,
  hashPassword, type SessionUser,
} from '../src/index.js';

let db: TestDb;
let admin: SessionUser;

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.pool.query(
    `insert into users (role, email, password_hash, display_name, status) values ('admin', 'admin@example.test', $1, 'Admin', 'approved') returning id`,
    [await hashPassword('AdminPass123')]);
  admin = { id: r.rows[0].id, role: 'admin', email: 'admin@example.test', displayName: 'Admin', status: 'approved' };
}, 60_000);
afterAll(async () => { await db.drop(); });

const confirm = async (email: string) => verifyEmailCode(db.pool, email, (await sendEmailCode(db.pool, email))!);
const code = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as DomainError).code; } };

describe('registration and sign in', () => {
  it('confirms the email with a code, then signs in to a read-only account until approved', async () => {
    const id = await registerCreator(db.pool, { email: 'Creator@Example.test', password: 'Passw0rd12345', displayName: 'Cee', city: 'Pune', niches: ['jobs'] });
    expect(await code(login(db.pool, 'creator@example.test', 'Passw0rd12345'))).toBe('email_unverified');
    const c = (await sendEmailCode(db.pool, 'creator@example.test'))!;
    expect(c).toMatch(/^\d{6}$/);
    const wrong = c === '111111' ? '222222' : '111111';
    expect(await code(verifyEmailCode(db.pool, 'creator@example.test', wrong))).toBe('bad_code');
    const s = await verifyEmailCode(db.pool, 'creator@example.test', c);
    expect(s.user.status).toBe('pending');
    expect(await code(verifyEmailCode(db.pool, 'creator@example.test', c))).toBe('bad_code'); // single use
    expect((await login(db.pool, 'creator@example.test', 'Passw0rd12345')).user.status).toBe('pending');
    const pending = await listPendingUsers(db.pool, admin);
    expect(pending.find((p) => p.id === id)?.submittedAt).toBeNull();
    // wallets exist from sign-up
    const n = (await db.pool.query('select count(*)::int n from accounts where owner_user_id = $1', [id])).rows[0].n;
    expect(n).toBe(2);
  });

  it('locks a code after five wrong tries', async () => {
    await registerCreator(db.pool, { email: 'lock@example.test', password: 'Passw0rd12345', displayName: 'L' });
    const c = (await sendEmailCode(db.pool, 'lock@example.test'))!;
    const wrong = c === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i++) await code(verifyEmailCode(db.pool, 'lock@example.test', wrong));
    expect(await code(verifyEmailCode(db.pool, 'lock@example.test', c))).toBe('bad_code');
  });

  it('rejects weak passwords and duplicate emails', async () => {
    expect(await code(registerCreator(db.pool, { email: 'w@example.test', password: 'short1', displayName: 'W' }))).toBe('weak_password');
    await registerBrand(db.pool, { email: 'dup@example.test', password: 'Passw0rd12345', displayName: 'D', businessName: 'Dup Co' });
    expect(await code(registerBrand(db.pool, { email: 'DUP@example.test', password: 'Passw0rd12345', displayName: 'D', businessName: 'Dup Co' }))).toBe('email_taken');
  });

  it('approval creates wallets and lets the user sign in; sessions can be revoked', async () => {
    const id = await registerBrand(db.pool, { email: 'brand@example.test', password: 'Passw0rd12345', displayName: 'Bee', businessName: 'Bee Co' });
    await confirm('brand@example.test');
    await decideUser(db.pool, admin, id, 'approve');
    const kinds = (await db.pool.query('select kind from accounts where owner_user_id = $1', [id])).rows.map((r) => r.kind);
    expect(kinds).toEqual(['brand_wallet']);
    const { token, user } = await login(db.pool, 'brand@example.test', 'Passw0rd12345');
    expect(user.role).toBe('brand');
    expect((await userFromToken(db.pool, token))?.id).toBe(id);
    await logout(db.pool, token);
    expect(await userFromToken(db.pool, token)).toBeNull();
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    expect(await code(login(db.pool, 'brand@example.test', 'wrong-password-1'))).toBe('bad_credentials');
    expect(await code(login(db.pool, 'nobody@example.test', 'whatever12345'))).toBe('bad_credentials');
  });
});

describe('admin decisions', () => {
  it('needs a reason to reject, and writes an audit entry', async () => {
    const id = await registerCreator(db.pool, { email: 'rej@example.test', password: 'Passw0rd12345', displayName: 'R' });
    expect(await code(decideUser(db.pool, admin, id, 'reject'))).toBe('reason_required');
    await decideUser(db.pool, admin, id, 'reject', 'followers could not be verified');
    await confirm('rej@example.test');
    const s = await login(db.pool, 'rej@example.test', 'Passw0rd12345');
    expect(s.user).toMatchObject({ status: 'rejected', reason: 'followers could not be verified' });
    const a = await db.pool.query(`select action, reason from audit_log where entity_id = $1 and action = 'user.reject'`, [id]);
    expect(a.rows[0]).toEqual({ action: 'user.reject', reason: 'followers could not be verified' });
  });

  it('is only for admins, and a user can be decided once even under a race', async () => {
    const id = await registerCreator(db.pool, { email: 'race@example.test', password: 'Passw0rd12345', displayName: 'Race' });
    const notAdmin = { ...admin, role: 'brand' as const };
    expect(await code(decideUser(db.pool, notAdmin, id, 'approve'))).toBe('forbidden');
    const res = await Promise.allSettled(Array.from({ length: 10 }, () => decideUser(db.pool, admin, id, 'approve')));
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const wallets = await db.pool.query('select count(*)::int n from accounts where owner_user_id = $1', [id]);
    expect(wallets.rows[0].n).toBe(2);
  });
});
