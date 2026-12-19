import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { Pool, PoolClient } from 'pg';
import { withTransaction } from '@rj/db';
import { DomainError, conflict } from './errors.js';
import { enqueue } from './notify.js';
import { writeAudit } from './audit.js';

export type Role = 'creator' | 'brand' | 'admin';
export interface SessionUser {
  id: string; role: Role; email: string; displayName: string; status: 'pending' | 'approved' | 'rejected' | 'suspended';
}

const SESSION_DAYS = 14;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export function validatePassword(pw: string): void {
  if (pw.length < 10) throw new DomainError('weak_password', 'password must be at least 10 characters');
  if (!/[a-z]/i.test(pw) || !/[0-9]/.test(pw)) throw new DomainError('weak_password', 'password needs letters and a number');
}

export const hashPassword = (pw: string) => hash(pw);
export const checkPassword = (hashed: string, pw: string) => verify(hashed, pw);

export const TERMS_VERSION = '2026-12-draft';
interface RegisterBase { email: string; password: string; displayName: string; phone?: string; acceptTerms?: boolean }
export interface RegisterCreator extends RegisterBase {
  city?: string; languages?: string[]; niches?: string[];
  channels?: { platform: string; url: string; followers?: number; proofUrl?: string }[];
}
export interface RegisterBrand extends RegisterBase {
  businessName: string; businessType?: string; contactName?: string; website?: string; gstin?: string; address?: string;
}

async function insertUser(c: PoolClient, role: Role, b: RegisterBase): Promise<string> {
  validatePassword(b.password);
  const email = b.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new DomainError('bad_email', 'invalid email');
  const pw = await hashPassword(b.password);
  try {
    const r = await c.query(
      `insert into users (role, email, phone, password_hash, display_name, terms_accepted_at, terms_version) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [role, email, b.phone ?? null, pw, b.displayName.trim(), b.acceptTerms ? new Date() : null, b.acceptTerms ? TERMS_VERSION : null],
    );
    return r.rows[0].id;
  } catch (e) {
    if ((e as { code?: string }).code === '23505') throw conflict('email_taken', 'email already registered');
    throw e;
  }
}

export async function registerCreator(pool: Pool, b: RegisterCreator): Promise<string> {
  return withTransaction(pool, async (c) => {
    const id = await insertUser(c, 'creator', b);
    await c.query(
      `insert into creator_profiles (user_id, city, languages, niches, channels) values ($1, $2, $3, $4, $5)`,
      [id, b.city ?? null, b.languages ?? [], b.niches ?? [], JSON.stringify(b.channels ?? [])],
    );
    await enqueue(c, id, 'user.registered');
    return id;
  });
}

export async function registerBrand(pool: Pool, b: RegisterBrand): Promise<string> {
  return withTransaction(pool, async (c) => {
    const id = await insertUser(c, 'brand', b);
    await c.query(
      `insert into brand_profiles (user_id, business_name, business_type, contact_name, website, gstin, address)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [id, b.businessName, b.businessType ?? null, b.contactName ?? null, b.website ?? null, b.gstin ?? null, b.address ?? null],
    );
    await enqueue(c, id, 'user.registered');
    return id;
  });
}

/** Returns a session token (set it in an httpOnly cookie). Only approved users can sign in. */
export async function login(pool: Pool, emailIn: string, password: string): Promise<{ token: string; user: SessionUser }> {
  const r = await pool.query(
    'select id, role, email, display_name, status, password_hash from users where email = $1',
    [emailIn.trim().toLowerCase()],
  );
  const row = r.rows[0];
  // same error for unknown email and wrong password
  const ok = row ? await checkPassword(row.password_hash, password) : (await hashPassword('x'), false);
  if (!row || !ok) throw new DomainError('bad_credentials', 'wrong email or password', 401);
  if (row.status === 'pending') throw new DomainError('pending_approval', 'your account is waiting for admin approval', 403);
  if (row.status !== 'approved') {
    const why = (await pool.query(`select reason from audit_log where entity = 'user' and entity_id::text = $1 and action in ('user.reject','user.suspend') and reason is not null order by id desc limit 1`, [row.id])).rows[0]?.reason as string | undefined;
    const head = row.status === 'rejected' ? 'Your registration was not approved.' : 'Your account is suspended.';
    throw new DomainError('account_blocked', `${head}${why ? ` Reason: ${why}` : ''} If you think this is a mistake, reply to the email we sent you.`, 403);
  }
  const token = randomBytes(32).toString('base64url');
  await pool.query(
    `insert into sessions (user_id, token_hash, expires_at) values ($1, $2, now() + make_interval(days => $3))`,
    [row.id, sha256(token), SESSION_DAYS],
  );
  return { token, user: { id: row.id, role: row.role, email: row.email, displayName: row.display_name, status: row.status } };
}

export async function userFromToken(pool: Pool, token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const r = await pool.query(
    `select u.id, u.role, u.email, u.display_name, u.status
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now() and u.status = 'approved'`,
    [sha256(token)],
  );
  const u = r.rows[0];
  return u ? { id: u.id, role: u.role, email: u.email, displayName: u.display_name, status: u.status } : null;
}

export async function logout(pool: Pool, token: string): Promise<void> {
  await pool.query('update sessions set revoked_at = now() where token_hash = $1 and revoked_at is null', [sha256(token)]);
}

const RESET_MINUTES = 60;
const RESET_MAX_PER_HOUR = 3;

/** Starts a reset. Answers the same whether or not the email exists, so it cannot be used to find out who has an account. */
export async function requestPasswordReset(pool: Pool, emailIn: string): Promise<void> {
  const email = emailIn.trim().toLowerCase();
  await withTransaction(pool, async (c) => {
    const u = (await c.query(`select id from users where email = $1 and status = 'approved' for update`, [email])).rows[0];
    if (!u) return;
    const recent = Number((await c.query(`select count(*) from password_resets where user_id = $1 and created_at > now() - interval '1 hour'`, [u.id])).rows[0].count);
    if (recent >= RESET_MAX_PER_HOUR) return;
    await c.query(`update password_resets set used_at = now() where user_id = $1 and used_at is null`, [u.id]);
    const token = randomBytes(32).toString('base64url');
    await c.query(`insert into password_resets (user_id, token_hash, expires_at) values ($1, $2, now() + make_interval(mins => $3))`, [u.id, sha256(token), RESET_MINUTES]);
    await enqueue(c, u.id, 'auth.reset', { token });
  });
}

/** Sets a new password from a reset link. The link works once, expires, and signs the person out everywhere. */
export async function resetPassword(pool: Pool, token: string, newPassword: string): Promise<void> {
  validatePassword(newPassword);
  const pwHash = await hashPassword(newPassword);
  await withTransaction(pool, async (c) => {
    const r = (await c.query(
      `select id, user_id from password_resets where token_hash = $1 and used_at is null and expires_at > now() for update`, [sha256(token)])).rows[0];
    if (!r) throw new DomainError('invalid_reset_link', 'this reset link is invalid or has expired', 400);
    await c.query(`update password_resets set used_at = now() where id = $1`, [r.id]);
    await c.query(`update password_resets set used_at = now() where user_id = $1 and used_at is null`, [r.user_id]);
    await c.query(`update users set password_hash = $2 where id = $1`, [r.user_id, pwHash]);
    await c.query(`update sessions set revoked_at = now() where user_id = $1 and revoked_at is null`, [r.user_id]);
    await writeAudit(c, { actorId: r.user_id, action: 'auth.password_reset', entity: 'user', entityId: r.user_id });
    await enqueue(c, r.user_id, 'auth.password_changed');
  });
}

/** Changes the password for a signed-in person who knows the current one. Other sessions are signed out; this one stays. */
export async function changePassword(pool: Pool, userId: string, currentToken: string, current: string, next: string): Promise<void> {
  validatePassword(next);
  const row = (await pool.query('select password_hash from users where id = $1', [userId])).rows[0];
  if (!row || !(await checkPassword(row.password_hash, current))) throw new DomainError('bad_credentials', 'your current password is not right', 400);
  const pwHash = await hashPassword(next);
  await withTransaction(pool, async (c) => {
    await c.query(`update users set password_hash = $2 where id = $1`, [userId, pwHash]);
    await c.query(`update sessions set revoked_at = now() where user_id = $1 and revoked_at is null and token_hash <> $2`, [userId, sha256(currentToken)]);
    await writeAudit(c, { actorId: userId, action: 'auth.password_change', entity: 'user', entityId: userId });
    await enqueue(c, userId, 'auth.password_changed');
  });
}

/** Signs the person out on every device. */
export async function logoutAll(pool: Pool, userId: string): Promise<void> {
  await pool.query('update sessions set revoked_at = now() where user_id = $1 and revoked_at is null', [userId]);
}
