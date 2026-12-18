import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { migrate } from './migrate.js';

export interface TestDb { pool: pg.Pool; url: string; drop: () => Promise<void>; }

/** Creates a throwaway, fully migrated database. Needs DATABASE_URL pointing at a server where the user can create databases. */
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
  pool.on('error', () => { /* idle connections are closed when the throwaway database is dropped */ });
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
