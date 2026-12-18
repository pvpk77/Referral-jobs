import type { Pool, PoolClient } from 'pg';
import { withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { DomainError, forbidden, notFound } from './errors.js';
import type { SessionUser } from './auth.js';
import { enqueue } from './notify.js';

export interface PendingUser {
  id: string; role: 'creator' | 'brand'; email: string; displayName: string; createdAt: Date; profile: unknown;
}

export async function listPendingUsers(pool: Pool, admin: SessionUser): Promise<PendingUser[]> {
  if (admin.role !== 'admin') throw forbidden();
  const r = await pool.query(
    `select u.id, u.role, u.email, u.display_name, u.created_at,
            coalesce(to_jsonb(cp) - 'user_id' - 'pan_encrypted' - 'payout_encrypted', to_jsonb(bp) - 'user_id') as profile
       from users u
       left join creator_profiles cp on cp.user_id = u.id
       left join brand_profiles bp on bp.user_id = u.id
      where u.status = 'pending' and u.role <> 'admin'
      order by u.created_at`);
  return r.rows.map((x) => ({ id: x.id, role: x.role, email: x.email, displayName: x.display_name, createdAt: x.created_at, profile: x.profile }));
}

async function createAccountsFor(c: PoolClient, userId: string, role: 'creator' | 'brand') {
  const kinds = role === 'brand' ? ['brand_wallet'] : ['creator_wallet', 'redemption_hold'];
  for (const kind of kinds) {
    await c.query(
      `insert into accounts (kind, owner_user_id) values ($1, $2) on conflict do nothing`,
      [kind, userId],
    );
  }
}

/** Approve or reject a registration. Rejection needs a reason. Approval creates the user's wallets. */
export async function decideUser(
  pool: Pool, admin: SessionUser, userId: string, decision: 'approve' | 'reject', reason?: string,
): Promise<void> {
  if (admin.role !== 'admin') throw forbidden();
  if (decision === 'reject' && !reason?.trim()) throw new DomainError('reason_required', 'a reason is required to reject');
  await withTransaction(pool, async (c) => {
    const r = await c.query('select id, role, status from users where id = $1 for update', [userId]);
    const u = r.rows[0];
    if (!u || u.role === 'admin') throw notFound('user');
    if (u.status !== 'pending') throw new DomainError('not_pending', `user is already ${u.status}`, 409);
    const next = decision === 'approve' ? 'approved' : 'rejected';
    await c.query('update users set status = $1 where id = $2', [next, userId]);
    if (decision === 'approve') await createAccountsFor(c, userId, u.role);
    await enqueue(c, userId, `user.${next}`, { reason });
    await writeAudit(c, {
      actorId: admin.id, action: `user.${decision}`, entity: 'user', entityId: userId,
      before: { status: u.status }, after: { status: next }, reason,
    });
  });
}
