import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { Pool, PoolClient } from 'pg';
import { withTransaction } from '@rj/db';
import { DomainError, conflict } from './errors.js';
import { enqueue } from './notify.js';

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

interface RegisterBase { email: string; password: string; displayName: string; phone?: string }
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
      `insert into users (role, email, phone, password_hash, display_name) values ($1, $2, $3, $4, $5) returning id`,
      [role, email, b.phone ?? null, pw, b.displayName.trim()],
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
  if (row.status !== 'approved') throw new DomainError('account_blocked', `account ${row.status}`, 403);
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
