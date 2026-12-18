import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { migrate } from '../src/migrate.js';

export interface TestDb { pool: pg.Pool; url: string; drop: () => Promise<void>; }

export async function createTestDb(): Promise<TestDb> {
  const base = process.env.DATABASE_URL ?? 'postgres://rj:rj@localhost:5432/rj';
  const name = `rj_test_${randomBytes(4).toString('hex')}`;
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();
  const u = new URL(base);
  u.pathname = `/${name}`;
  await migrate(u.toString());
  const pool = new pg.Pool({ connectionString: u.toString(), max: 25 });
  return {
    pool,
    url: u.toString(),
    drop: async () => {
      await pool.end();
      const a = new pg.Client({ connectionString: base });
      await a.connect();
      await a.query(`drop database if exists ${name} with (force)`);
      await a.end();
    },
  };
}

export async function makeUser(pool: pg.Pool, role: 'creator' | 'brand' | 'admin', tag: string): Promise<string> {
  const r = await pool.query(
    `insert into users (role, email, password_hash, display_name, status) values ($1, $2, 'x', $3, 'approved') returning id`,
    [role, `${tag}-${randomBytes(3).toString('hex')}@example.test`, tag],
  );
  return r.rows[0].id;
}

export async function makeAccount(pool: pg.Pool, kind: string, ownerId: string | null, allowNegative = false): Promise<string> {
  const r = await pool.query(
    'insert into accounts (kind, owner_user_id, allow_negative) values ($1, $2, $3) returning id',
    [kind, ownerId, allowNegative],
  );
  return r.rows[0].id;
}
