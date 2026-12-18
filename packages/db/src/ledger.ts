import type { PoolClient } from 'pg';

export type LedgerKind =
  | 'plan_purchase' | 'topup' | 'campaign_hold' | 'hold_release' | 'spend'
  | 'reward_credit' | 'redemption_hold' | 'payout' | 'refund' | 'adjustment';

export interface Posting {
  kind: LedgerKind;
  idempotencyKey: string;
  entries: { accountId: string; amountPaise: bigint }[];
  reference?: Record<string, unknown>;
  note?: string;
  createdBy?: string;
}

export class InsufficientFunds extends Error {
  constructor() { super('insufficient funds'); }
}

/**
 * Post one balanced ledger transaction. Run inside a database transaction.
 * Accounts are locked in id order so two postings can never deadlock each other.
 * Returns the transaction id, or the existing id when the idempotency key was already used.
 */
export async function postTransaction(client: PoolClient, p: Posting): Promise<{ id: string; replayed: boolean }> {
  const total = p.entries.reduce((s, e) => s + e.amountPaise, 0n);
  if (total !== 0n) throw new Error(`unbalanced posting: ${total}`);
  if (p.entries.length < 2) throw new Error('a posting needs at least two entries');

  const existing = await client.query('select id from ledger_transactions where idempotency_key = $1', [p.idempotencyKey]);
  if (existing.rowCount) return { id: existing.rows[0].id, replayed: true };

  const ids = [...new Set(p.entries.map((e) => e.accountId))].sort();
  await client.query('select id from accounts where id = any($1::uuid[]) order by id for update', [ids]);

  const t = await client.query(
    `insert into ledger_transactions (kind, idempotency_key, reference, note, created_by)
     values ($1, $2, $3, $4, $5)
     on conflict (idempotency_key) do nothing returning id`,
    [p.kind, p.idempotencyKey, JSON.stringify(p.reference ?? {}), p.note ?? null, p.createdBy ?? null],
  );
  if (!t.rowCount) {
    const again = await client.query('select id from ledger_transactions where idempotency_key = $1', [p.idempotencyKey]);
    return { id: again.rows[0].id, replayed: true };
  }
  const id: string = t.rows[0].id;
  try {
    for (const e of p.entries) {
      await client.query('insert into ledger_entries (transaction_id, account_id, amount_paise) values ($1, $2, $3)', [id, e.accountId, e.amountPaise.toString()]);
    }
  } catch (err) {
    if ((err as { code?: string }).code === '23514') throw new InsufficientFunds();
    throw err;
  }
  return { id, replayed: false };
}

export async function withTransaction<T>(pool: import('pg').Pool, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    try { await c.query('rollback'); } catch { /* ignore */ }
    throw e;
  } finally {
    c.release();
  }
}
