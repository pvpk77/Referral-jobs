import pg from 'pg';
import { randomBytes } from 'node:crypto';

export { createTestDb, type TestDb } from '../src/testing.js';

export async function makeUser(pool: pg.Pool, role: 'creator' | 'brand' | 'admin', tag: string): Promise<string> {
  const r = await pool.query(
    `insert into users (role, email, password_hash, display_name, status) values ($1, $2, 'x', $3, 'approved') returning id`,
    [role, `${tag}-${randomBytes(3).toString('hex')}@example.test`, tag],
  );
  return r.rows[0].id;
}

const PLATFORM_KINDS = ['platform_cash', 'platform_revenue', 'adjustment'];

export async function makeAccount(pool: pg.Pool, kind: string, ownerId: string | null, allowNegative = false): Promise<string> {
  // The migration already creates exactly one of each platform account.
  if (PLATFORM_KINDS.includes(kind)) return (await pool.query('select id from accounts where kind = $1', [kind])).rows[0].id;
  const r = await pool.query(
    'insert into accounts (kind, owner_user_id, allow_negative) values ($1, $2, $3) returning id',
    [kind, ownerId, allowNegative],
  );
  return r.rows[0].id;
}
