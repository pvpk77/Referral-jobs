import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import { changePassword, checkPassword, hashPassword, login, requestPasswordReset, resetPassword, userFromToken } from '../src/index.js';

let db: TestDb; let userId = ''; let token = '';
const pw = 'OldPassw0rd!', fresh = 'BrandNew99pass';
const resetToken = async () => (await db.pool.query(`select data->>'token' as t from notifications where template = 'auth.reset' and status = 'queued' order by id desc limit 1`)).rows[0]?.t as string | undefined;

beforeAll(async () => {
  db = await createTestDb();
  userId = (await db.pool.query(`insert into users (email, password_hash, role, status, display_name) values ('a@rj.test', $1, 'creator', 'approved', 'Asha Kumar') returning id`, [await hashPassword(pw)])).rows[0].id;
  await db.pool.query(`insert into users (email, password_hash, role, status, display_name) values ('p@rj.test', $1, 'creator', 'suspended', 'Suspended Person')`, [await hashPassword(pw)]);
  token = (await login(db.pool, 'a@rj.test', pw)).token;
});
afterAll(async () => { await db.drop(); });

describe('password reset', () => {
  it('does nothing visible for unknown or suspended emails, so accounts cannot be discovered', async () => {
    await requestPasswordReset(db.pool, 'nobody@rj.test');
    await requestPasswordReset(db.pool, 'p@rj.test');
    expect(Number((await db.pool.query(`select count(*) from password_resets`)).rows[0].count)).toBe(0);
  });
  it('queues one email with a link token, and stores only its hash', async () => {
    await requestPasswordReset(db.pool, ' A@rj.test ');
    const t = await resetToken();
    expect(t).toBeTruthy();
    const stored = (await db.pool.query(`select token_hash from password_resets`)).rows[0].token_hash;
    expect(stored).not.toContain(t!);
  });
  it('a newer request replaces the older link', async () => {
    const first = (await resetToken())!;
    await requestPasswordReset(db.pool, 'a@rj.test');
    await expect(resetPassword(db.pool, first, fresh)).rejects.toMatchObject({ code: 'invalid_reset_link' });
  });
  it('caps requests at three per hour per account', async () => {
    for (let i = 0; i < 5; i++) await requestPasswordReset(db.pool, 'a@rj.test');
    expect(Number((await db.pool.query(`select count(*) from password_resets`)).rows[0].count)).toBe(3);
  });
  it('rejects weak passwords and bad or expired links', async () => {
    const t = (await resetToken())!;
    await expect(resetPassword(db.pool, t, 'short1')).rejects.toMatchObject({ code: 'weak_password' });
    await expect(resetPassword(db.pool, 'not-a-token', fresh)).rejects.toMatchObject({ code: 'invalid_reset_link' });
    await db.pool.query(`update password_resets set expires_at = now() - interval '1 minute' where used_at is null`);
    await expect(resetPassword(db.pool, t, fresh)).rejects.toMatchObject({ code: 'invalid_reset_link' });
  });
  it('sets the new password once, signs out every session and queues a notice', async () => {
    await db.pool.query(`update password_resets set used_at = now() where used_at is null`);
    await requestPasswordReset(db.pool, 'a@rj.test').catch(() => {});
    await db.pool.query(`delete from password_resets`);
    await requestPasswordReset(db.pool, 'a@rj.test');
    const t = (await resetToken())!;
    expect(await userFromToken(db.pool, token)).not.toBeNull();
    await resetPassword(db.pool, t, fresh);
    expect(await userFromToken(db.pool, token)).toBeNull();
    await expect(login(db.pool, 'a@rj.test', pw)).rejects.toMatchObject({ code: 'bad_credentials' });
    expect((await login(db.pool, 'a@rj.test', fresh)).user.email).toBe('a@rj.test');
    await expect(resetPassword(db.pool, t, 'Another1234pass')).rejects.toMatchObject({ code: 'invalid_reset_link' });
    expect(Number((await db.pool.query(`select count(*) from notifications where template = 'auth.password_changed'`)).rows[0].count)).toBe(1);
    expect(Number((await db.pool.query(`select count(*) from audit_log where action = 'auth.password_reset'`)).rows[0].count)).toBe(1);
  });
});

describe('change password while signed in', () => {
  it('needs the current password, keeps this session and ends the others', async () => {
    const a = (await login(db.pool, 'a@rj.test', fresh)).token;
    const b = (await login(db.pool, 'a@rj.test', fresh)).token;
    await expect(changePassword(db.pool, userId, a, 'wrong-password1', 'Changed1234pass')).rejects.toMatchObject({ code: 'bad_credentials' });
    await changePassword(db.pool, userId, a, fresh, 'Changed1234pass');
    expect(await userFromToken(db.pool, a)).not.toBeNull();
    expect(await userFromToken(db.pool, b)).toBeNull();
    const h = (await db.pool.query('select password_hash from users where id = $1', [userId])).rows[0].password_hash;
    expect(await checkPassword(h, 'Changed1234pass')).toBe(true);
  });
  it('the reset token is wiped from the queue once the email is sent', async () => {
    const { flushNotifications } = await import('../src/index.js');
    await db.pool.query(`update notifications set next_try_at = now()`);
    const sent: string[] = [];
    await flushNotifications(db.pool, { send: async (m) => { sent.push(m.subject); } });
    expect(sent.some((s) => s.includes('Reset'))).toBe(true);
    const left = (await db.pool.query(`select count(*) from notifications where template = 'auth.reset' and data ? 'token'`)).rows[0].count;
    expect(Number(left)).toBe(0);
  });
});
