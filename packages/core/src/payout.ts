import type { Pool } from 'pg';
import { withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { DomainError, forbidden, notFound } from './errors.js';
import { decryptField, encryptField } from './crypto.js';
import type { SessionUser } from './auth.js';

export type PayoutDetails =
  | { method: 'upi'; upiId: string }
  | { method: 'bank'; accountName: string; accountNumber: string; ifsc: string; bankName?: string };

export function validatePayout(d: PayoutDetails): PayoutDetails {
  if (d.method === 'upi') {
    const upi = d.upiId.trim();
    if (!/^[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}$/.test(upi)) throw new DomainError('bad_upi', 'enter a valid UPI id like name@bank');
    return { method: 'upi', upiId: upi };
  }
  const acct = d.accountNumber.replace(/\s/g, '');
  const ifsc = d.ifsc.trim().toUpperCase();
  if (!/^\d{9,18}$/.test(acct)) throw new DomainError('bad_account', 'account number must be 9 to 18 digits');
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) throw new DomainError('bad_ifsc', 'invalid IFSC code');
  if (!d.accountName.trim()) throw new DomainError('bad_account', 'account holder name is required');
  return { method: 'bank', accountName: d.accountName.trim(), accountNumber: acct, ifsc, bankName: d.bankName?.trim() };
}

export const maskPayout = (d: PayoutDetails) =>
  d.method === 'upi'
    ? { method: 'upi' as const, upiId: d.upiId.replace(/^(.{2}).*(@.*)$/, '$1***$2') }
    : { method: 'bank' as const, accountName: d.accountName, accountNumber: `••••${d.accountNumber.slice(-4)}`, ifsc: d.ifsc, bankName: d.bankName };

export async function setPayoutDetails(pool: Pool, user: SessionUser, details: PayoutDetails): Promise<void> {
  if (user.role === 'admin') throw forbidden();
  const clean = validatePayout(details);
  const table = user.role === 'creator' ? 'creator_profiles' : 'brand_profiles';
  await withTransaction(pool, async (c) => {
    await c.query(`update ${table} set payout_encrypted = $2 where user_id = $1`, [user.id, encryptField(JSON.stringify(clean))]);
    await writeAudit(c, { actorId: user.id, action: 'payout_details.update', entity: 'user', entityId: user.id, after: { method: clean.method } });
  });
}

export async function getPayoutDetails(pool: Pool, user: { id: string; role: string }): Promise<PayoutDetails | null> {
  const table = user.role === 'creator' ? 'creator_profiles' : 'brand_profiles';
  const r = await pool.query(`select payout_encrypted from ${table} where user_id = $1`, [user.id]);
  const blob = r.rows[0]?.payout_encrypted as string | undefined;
  return blob ? (JSON.parse(decryptField(blob)) as PayoutDetails) : null;
}

export async function myPayoutDetails(pool: Pool, user: SessionUser) {
  const d = await getPayoutDetails(pool, user);
  return d ? maskPayout(d) : null;
}

export async function setPan(pool: Pool, user: SessionUser, pan: string): Promise<void> {
  if (user.role !== 'creator') throw forbidden('creators only');
  const p = pan.trim().toUpperCase();
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(p)) throw new DomainError('bad_pan', 'invalid PAN');
  await pool.query('update creator_profiles set pan_encrypted = $2 where user_id = $1', [user.id, encryptField(p)]);
}

export async function adminGetPan(pool: Pool, admin: SessionUser, creatorId: string): Promise<string | null> {
  if (admin.role !== 'admin') throw forbidden();
  const r = await pool.query('select pan_encrypted from creator_profiles where user_id = $1', [creatorId]);
  if (!r.rowCount) throw notFound('creator');
  await withTransaction(pool, (c) => writeAudit(c, { actorId: admin.id, action: 'pan.view', entity: 'user', entityId: creatorId }));
  return r.rows[0].pan_encrypted ? decryptField(r.rows[0].pan_encrypted) : null;
}
