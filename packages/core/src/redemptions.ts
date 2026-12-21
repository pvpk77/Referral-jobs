import { mediaUrl } from './uploads.js';
import type { Pool, PoolClient } from 'pg';
import { InsufficientFunds, postTransaction, withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { DomainError, conflict, forbidden, notFound } from './errors.js';
import { decryptField, encryptField } from './crypto.js';
import { getPayoutDetails, maskPayout, type PayoutDetails } from './payout.js';
import { getSetting } from './settings.js';
import { platformAccount } from './billing.js';
import { isSettlementWindow } from './window.js';
import type { SessionUser } from './auth.js';
import { enqueue } from './notify.js';

export async function redemptionWindowOpen(pool: Pool, now = new Date()) {
  return isSettlementWindow(now, await getSetting(pool, 'settlement_window_start_day', 24), await getSetting(pool, 'settlement_window_end_day', 25));
}

async function accountOf(c: PoolClient, userId: string, kind: 'brand_wallet' | 'creator_wallet' | 'redemption_hold'): Promise<string> {
  if (kind === 'redemption_hold') await c.query(`insert into accounts (kind, owner_user_id) values ('redemption_hold', $1) on conflict do nothing`, [userId]);
  const r = await c.query('select id from accounts where owner_user_id = $1 and kind = $2', [userId, kind]);
  if (!r.rowCount) throw notFound('wallet');
  return r.rows[0].id;
}

/**
 * A creator (earnings) or brand (refund of unused credit) asks to take money out. Only on the 24th and 25th (IST),
 * one open request at a time, payout details required. The amount moves into a hold so it cannot be spent twice.
 */
export async function requestRedemption(pool: Pool, user: SessionUser, amountPaise: number, now = new Date()): Promise<string> {
  if (user.role === 'admin') throw forbidden();
  if (!(await redemptionWindowOpen(pool, now))) throw new DomainError('window_closed', 'redemption requests are open on the 24th and 25th of each month');
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new DomainError('bad_amount', 'enter a valid amount');
  const min = user.role === 'creator' ? await getSetting(pool, 'min_creator_redemption_paise', 50000) : await getSetting(pool, 'min_brand_refund_paise', 100000);
  if (amountPaise < min) throw new DomainError('below_minimum', `minimum is ${min} paise`);
  const details = await getPayoutDetails(pool, user);
  if (!details) throw new DomainError('no_payout_details', 'add your bank or UPI details first');

  return withTransaction(pool, async (c) => {
    const walletId = await accountOf(c, user.id, user.role === 'creator' ? 'creator_wallet' : 'brand_wallet');
    const holdId = await accountOf(c, user.id, 'redemption_hold');
    let req;
    try {
      req = await c.query(`insert into redemption_requests (user_id, amount_paise, payout_snapshot) values ($1,$2,$3) returning id`,
        [user.id, amountPaise, encryptField(JSON.stringify(details))]);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw conflict('request_open', 'you already have an open request');
      throw e;
    }
    try {
      await postTransaction(c, {
        kind: 'redemption_hold', idempotencyKey: `redemption-hold:${req.rows[0].id}`,
        entries: [{ accountId: walletId, amountPaise: -BigInt(amountPaise) }, { accountId: holdId, amountPaise: BigInt(amountPaise) }],
        reference: { redemptionId: req.rows[0].id }, createdBy: user.id,
      });
    } catch (e) {
      if (e instanceof InsufficientFunds) throw new DomainError('insufficient_funds', 'amount is more than your balance', 402);
      throw e;
    }
    return req.rows[0].id;
  });
}

async function giveBack(c: PoolClient, r: { id: string; user_id: string; amount_paise: string }, role: string, actor: string, why: string) {
  await postTransaction(c, {
    kind: 'hold_release', idempotencyKey: `redemption-release:${r.id}`,
    entries: [
      { accountId: await accountOf(c, r.user_id, 'redemption_hold'), amountPaise: -BigInt(r.amount_paise) },
      { accountId: await accountOf(c, r.user_id, role === 'creator' ? 'creator_wallet' : 'brand_wallet'), amountPaise: BigInt(r.amount_paise) },
    ],
    reference: { redemptionId: r.id, why }, createdBy: actor,
  });
}

async function lockRequest(c: PoolClient, id: string, allowed: string[]) {
  const r = (await c.query(`select rr.*, u.role from redemption_requests rr join users u on u.id = rr.user_id where rr.id = $1 for update of rr`, [id])).rows[0];
  if (!r) throw notFound('request');
  if (!allowed.includes(r.status)) throw conflict('bad_state', `request is ${r.status}`);
  return r;
}

/** Admin can decide any time, there is no window for admin. Rejection needs a reason and returns the money to the wallet. */
export async function decideRedemption(pool: Pool, admin: SessionUser, id: string, decision: 'approve' | 'reject', reason?: string) {
  if (admin.role !== 'admin') throw forbidden();
  if (decision === 'reject' && !reason?.trim()) throw new DomainError('reason_required', 'a reason is required to reject');
  await withTransaction(pool, async (c) => {
    const r = await lockRequest(c, id, ['open']);
    if (decision === 'reject') await giveBack(c, r, r.role, admin.id, 'rejected');
    await c.query(`update redemption_requests set status = $2, decided_by = $3, decided_at = now(), reason = $4 where id = $1`,
      [id, decision === 'approve' ? 'approved' : 'rejected', admin.id, reason ?? null]);
    await enqueue(c, r.user_id, `redemption.${decision === 'approve' ? 'approved' : 'rejected'}`, { amountPaise: String(r.amount_paise), reason });
    await writeAudit(c, { actorId: admin.id, action: `redemption.${decision}`, entity: 'redemption', entityId: id, reason });
  });
}

/** After the manual transfer: record the bank or UPI reference. Money leaves the platform. */
export async function markRedemptionPaid(pool: Pool, admin: SessionUser, id: string, reference: string) {
  if (admin.role !== 'admin') throw forbidden();
  if (!reference.trim()) throw new DomainError('reference_required', 'enter the transaction reference');
  await withTransaction(pool, async (c) => {
    const r = await lockRequest(c, id, ['approved']);
    await postTransaction(c, {
      kind: 'payout', idempotencyKey: `payout:${id}`,
      entries: [
        { accountId: await accountOf(c, r.user_id, 'redemption_hold'), amountPaise: -BigInt(r.amount_paise) },
        { accountId: await platformAccount(c, 'platform_cash'), amountPaise: BigInt(r.amount_paise) },
      ],
      reference: { redemptionId: id, payoutReference: reference }, createdBy: admin.id,
    });
    await c.query(`update redemption_requests set status = 'paid', payout_reference = $2, paid_at = now() where id = $1`, [id, reference.trim()]);
    await enqueue(c, r.user_id, 'redemption.paid', { amountPaise: String(r.amount_paise), reference: reference.trim() });
    await writeAudit(c, { actorId: admin.id, action: 'redemption.paid', entity: 'redemption', entityId: id, after: { reference } });
  });
}

/** The transfer bounced: the money goes back to the user's wallet and they can ask again. */
export async function markRedemptionFailed(pool: Pool, admin: SessionUser, id: string, reason: string) {
  if (admin.role !== 'admin') throw forbidden();
  if (!reason.trim()) throw new DomainError('reason_required', 'a reason is required');
  await withTransaction(pool, async (c) => {
    const r = await lockRequest(c, id, ['approved']);
    await giveBack(c, r, r.role, admin.id, 'payment failed');
    await c.query(`update redemption_requests set status = 'failed', reason = $2 where id = $1`, [id, reason]);
    await enqueue(c, r.user_id, 'redemption.failed', { amountPaise: String(r.amount_paise), reason });
    await writeAudit(c, { actorId: admin.id, action: 'redemption.failed', entity: 'redemption', entityId: id, reason });
  });
}

export async function myRedemptions(pool: Pool, user: SessionUser) {
  const r = await pool.query(`select id, amount_paise, status, created_at, decided_at, paid_at, payout_reference, reason from redemption_requests where user_id = $1 order by created_at desc`, [user.id]);
  return r.rows.map((x) => ({ id: x.id, amountPaise: Number(x.amount_paise), status: x.status, requestedAt: x.created_at, decidedAt: x.decided_at, paidAt: x.paid_at, reference: x.payout_reference, reason: x.reason }));
}

export async function adminRedemptions(pool: Pool, admin: SessionUser, status = 'open') {
  if (admin.role !== 'admin') throw forbidden();
  const r = await pool.query(
    `select rr.*, u.display_name, u.role, u.email, u.avatar_key, bp.business_name from redemption_requests rr join users u on u.id = rr.user_id left join brand_profiles bp on bp.user_id = u.id where rr.status = $1 order by rr.created_at`, [status]);
  return r.rows.map((x) => ({
    id: x.id, userId: x.user_id, name: (x.role === 'brand' && x.business_name ? x.business_name : x.display_name), contact: x.display_name, avatarUrl: mediaUrl(x.avatar_key), role: x.role, amountPaise: Number(x.amount_paise), status: x.status, requestedAt: x.created_at, reference: x.payout_reference ?? null, reason: x.reason ?? null, paidAt: x.paid_at ?? null,
    payout: x.payout_snapshot ? maskPayout(JSON.parse(decryptField(x.payout_snapshot)) as PayoutDetails) : null,
  }));
}

/** One CSV of every approved request, with full details, for the manual bank/UPI batch. Every export is audited. */
export async function payoutBatchCsv(pool: Pool, admin: SessionUser): Promise<string> {
  if (admin.role !== 'admin') throw forbidden();
  const r = await pool.query(`select rr.id, rr.amount_paise, rr.payout_snapshot, u.display_name from redemption_requests rr join users u on u.id = rr.user_id where rr.status = 'approved' order by rr.created_at`);
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lines = ['request_id,name,method,account_or_upi,ifsc,amount_inr'];
  for (const x of r.rows) {
    const d = JSON.parse(decryptField(x.payout_snapshot)) as PayoutDetails;
    lines.push([x.id, esc(x.display_name), d.method, esc(d.method === 'upi' ? d.upiId : d.accountNumber), d.method === 'bank' ? d.ifsc : '', (Number(x.amount_paise) / 100).toFixed(2)].join(','));
  }
  await withTransaction(pool, (c) => writeAudit(c, { actorId: admin.id, action: 'payout.export', entity: 'redemption', after: { rows: r.rowCount } }));
  return lines.join('\n') + '\n';
}

/** The smallest amount this person can ask for. */
export async function redemptionMinimum(pool: Pool, user: SessionUser): Promise<number> {
  return Number(user.role === 'creator' ? await getSetting(pool, 'min_creator_redemption_paise', 50000) : await getSetting(pool, 'min_brand_refund_paise', 100000));
}
