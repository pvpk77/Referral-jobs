import type { Pool, PoolClient } from 'pg';

type Q = Pool | PoolClient;

export async function getSetting<T = number>(q: Q, key: string, fallback: T): Promise<T> {
  const r = await q.query('select value from settings where key = $1', [key]);
  return r.rowCount ? (r.rows[0].value as T) : fallback;
}
