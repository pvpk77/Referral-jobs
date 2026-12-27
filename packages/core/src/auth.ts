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
  /** When the verification form was sent; null until then. Only meaningful while not approved. */
  submittedAt?: string | null;
  avatarUrl?: string | null;
  /** Why the account was rejected, shown to the person so they can fix it. */
  reason?: string | null;
  /** Dashboard colour theme. */
  theme?: Theme;
}
export const THEMES = ['green', 'purple', 'blue'] as const;
export type Theme = (typeof THEMES)[number];

/** Saves the dashboard theme a person picked. */
export async function setTheme(pool: Pool, user: SessionUser, theme: string): Promise<void> {
  if (!(THEMES as readonly string[]).includes(theme)) throw new DomainError('bad_theme', 'Pick one of the themes shown.');
  await pool.query('update users set theme = $2 where id = $1', [user.id, theme]);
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
      `insert into users (role, email, phone, password_hash, display_name, terms_accepted_at, terms_version, email_verified_at) values ($1, $2, $3, $4, $5, $6, $7, null) returning id`,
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
    await afterSignup(c, id, 'creator');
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
    await afterSignup(c, id, 'brand');
    return id;
  });
}

/** New accounts get their wallets at once (they show ₹0 while browsing) and an email code. */
async function afterSignup(c: PoolClient, id: string, role: 'creator' | 'brand') {
  const kinds = role === 'brand' ? ['brand_wallet'] : ['creator_wallet', 'redemption_hold'];
  for (const k of kinds) await c.query('insert into accounts (kind, owner_user_id) values ($1, $2) on conflict do nothing', [k, id]);
  await c.query(`insert into audit_log (actor_id, action, entity, entity_id) values ($1, 'user.signup', 'user', $2)`, [id, id]);
}

// ---------- email codes ----------
const CODE_MINUTES = 15;
const CODE_MAX_PER_HOUR = 5;
const CODE_MAX_ATTEMPTS = 5;

/** Sends a fresh 6-digit code. Returns the code itself only so test mode can show it; never send it to a browser otherwise. */
export async function sendEmailCode(pool: Pool, emailIn: string): Promise<string | null> {
  const u = (await pool.query('select id, email_verified_at from users where email = $1', [emailIn.trim().toLowerCase()])).rows[0];
  if (!u || u.email_verified_at) return null;
  const recent = Number((await pool.query(`select count(*) n from email_codes where user_id = $1 and created_at > now() - interval '1 hour'`, [u.id])).rows[0].n);
  if (recent >= CODE_MAX_PER_HOUR) throw new DomainError('too_many_codes', 'too many codes requested. Try again in an hour.', 429);
  const code = String(100000 + (randomBytes(4).readUInt32BE(0) % 900000));
  await withTransaction(pool, async (c) => {
    await c.query('update email_codes set used_at = now() where user_id = $1 and used_at is null', [u.id]);
    await c.query(`insert into email_codes (user_id, code_hash, expires_at) values ($1, $2, now() + make_interval(mins => $3))`, [u.id, sha256(`${u.id}:${code}`), CODE_MINUTES]);
    await enqueue(c, u.id, 'auth.verify_code', { code, minutes: CODE_MINUTES });
  });
  return code;
}

/** Checks the code, marks the email verified and signs the person in. */
export async function verifyEmailCode(pool: Pool, emailIn: string, code: string): Promise<{ token: string; user: SessionUser }> {
  const bad = () => new DomainError('bad_code', 'That code is wrong or has expired. Ask for a new one.', 400);
  const u = (await pool.query('select id, email_verified_at, status from users where email = $1', [emailIn.trim().toLowerCase()])).rows[0];
  if (!u) throw bad();
  if (!u.email_verified_at) {
    const row = (await pool.query(`select id, code_hash, attempts from email_codes where user_id = $1 and used_at is null and expires_at > now() order by id desc limit 1`, [u.id])).rows[0];
    if (!row || row.attempts >= CODE_MAX_ATTEMPTS) throw bad();
    if (row.code_hash !== sha256(`${u.id}:${code.trim()}`)) {
      await pool.query('update email_codes set attempts = attempts + 1 where id = $1', [row.id]);
      throw bad();
    }
    await pool.query('update email_codes set used_at = now() where id = $1', [row.id]);
    await pool.query('update users set email_verified_at = now() where id = $1', [u.id]);
  } else throw bad();
  if (u.status === 'suspended') throw new DomainError('account_blocked', 'Your account is suspended.', 403);
  return openSession(pool, u.id);
}

async function openSession(pool: Pool, userId: string): Promise<{ token: string; user: SessionUser }> {
  const token = randomBytes(32).toString('base64url');
  await pool.query(
    `insert into sessions (user_id, token_hash, expires_at) values ($1, $2, now() + make_interval(days => $3))`,
    [userId, sha256(token), SESSION_DAYS],
  );
  return { token, user: (await userFromToken(pool, token))! };
}

/** Returns a session token (set it in an httpOnly cookie). Anyone with a confirmed email can sign in, except suspended accounts.
 *  Unapproved people get a read-only dashboard until an admin approves their verification form. */
export async function login(pool: Pool, emailIn: string, password: string): Promise<{ token: string; user: SessionUser }> {
  const r = await pool.query(
    'select id, role, email, display_name, status, password_hash, email_verified_at from users where email = $1',
    [emailIn.trim().toLowerCase()],
  );
  const row = r.rows[0];
  // same error for unknown email and wrong password
  const ok = row ? await checkPassword(row.password_hash, password) : (await hashPassword('x'), false);
  if (!row || !ok) throw new DomainError('bad_credentials', 'wrong email or password', 401);
  if (!row.email_verified_at) throw new DomainError('email_unverified', 'Confirm your email first. We sent you a code.', 403);
  if (row.status === 'suspended') {
    const why = (await pool.query(`select reason from audit_log where entity = 'user' and entity_id::text = $1 and action = 'user.suspend' and reason is not null order by id desc limit 1`, [row.id])).rows[0]?.reason as string | undefined;
    throw new DomainError('account_blocked', `Your account is suspended.${why ? ` Reason: ${why}` : ''} If you think this is a mistake, reply to the email we sent you.`, 403);
  }
  return openSession(pool, row.id);
}

export async function userFromToken(pool: Pool, token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const r = await pool.query(
    `select u.id, u.role, u.email, u.display_name, u.status, u.verification_submitted_at, u.avatar_key, u.theme,
            case when u.status = 'rejected' then (select reason from audit_log where entity = 'user' and entity_id = u.id::text and action = 'user.reject' order by id desc limit 1) end as reason
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now() and u.status <> 'suspended' and u.email_verified_at is not null`,
    [sha256(token)],
  );
  const u = r.rows[0];
  return u ? { id: u.id, role: u.role, email: u.email, displayName: u.display_name, status: u.status, submittedAt: u.verification_submitted_at, avatarUrl: u.avatar_key ? `/api/media/${u.avatar_key}` : null, reason: u.reason ?? null, theme: u.theme } : null;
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
    const u = (await c.query(`select id from users where email = $1 and status <> 'suspended' and email_verified_at is not null for update`, [email])).rows[0];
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
