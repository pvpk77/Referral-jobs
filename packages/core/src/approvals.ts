import type { Pool, PoolClient } from 'pg';
import { withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { DomainError, forbidden, notFound } from './errors.js';
import type { SessionUser } from './auth.js';
import { enqueue } from './notify.js';

export interface PendingUser {
  id: string; role: 'creator' | 'brand'; email: string; displayName: string; createdAt: Date; profile: unknown;
  /** When they sent the verification form. Null: signed up and browsing, nothing to decide yet. */
  submittedAt: Date | null; avatarUrl: string | null; phone: string | null;
}

export async function listPendingUsers(pool: Pool, admin: SessionUser): Promise<PendingUser[]> {
  if (admin.role !== 'admin') throw forbidden();
  const r = await pool.query(
    `select u.id, u.role, u.email, u.display_name, u.created_at, u.verification_submitted_at, u.avatar_key, u.phone,
            coalesce(to_jsonb(cp) - 'user_id' - 'pan_encrypted' - 'payout_encrypted', to_jsonb(bp) - 'user_id') as profile
       from users u
       left join creator_profiles cp on cp.user_id = u.id
       left join brand_profiles bp on bp.user_id = u.id
      where u.status = 'pending' and u.role <> 'admin' and u.email_verified_at is not null
      order by u.verification_submitted_at nulls last, u.created_at`);
  return r.rows.map((x) => ({ id: x.id, role: x.role, email: x.email, displayName: x.display_name, createdAt: x.created_at, profile: x.profile,
    submittedAt: x.verification_submitted_at, avatarUrl: x.avatar_key ? `/api/media/${x.avatar_key}` : null, phone: x.phone }));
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
    const r = await c.query('select id, role, status, verification_submitted_at from users where id = $1 for update', [userId]);
    const u = r.rows[0];
    if (!u || u.role === 'admin') throw notFound('user');
    if (u.status !== 'pending') throw new DomainError('not_pending', `user is already ${u.status}`, 409);
    const next = decision === 'approve' ? 'approved' : 'rejected';
    // An admin's approval vouches for the person, so the email counts as confirmed too.
    await c.query(`update users set status = $1::user_status, email_verified_at = case when $3 then coalesce(email_verified_at, now()) else email_verified_at end where id = $2`, [next, userId, next === 'approved']);
    if (decision === 'approve') await createAccountsFor(c, userId, u.role);
    await enqueue(c, userId, `user.${next}`, { reason });
    await writeAudit(c, {
      actorId: admin.id, action: `user.${decision}`, entity: 'user', entityId: userId,
      before: { status: u.status }, after: { status: next }, reason,
    });
  });
}

/** What each role must fill in before sending the form. Returns the missing items in plain words. */
export async function verificationGaps(pool: Pool | PoolClient, user: SessionUser): Promise<string[]> {
  const u = (await pool.query('select phone, avatar_key from users where id = $1', [user.id])).rows[0];
  const miss: string[] = [];
  if (!u?.phone?.trim()) miss.push('phone number');
  if (user.role === 'creator') {
    const p = (await pool.query('select niches, channels, avg_views, audience_notes from creator_profiles where user_id = $1', [user.id])).rows[0];
    if (!u?.avatar_key) miss.push('profile photo');
    if (!(p?.channels ?? []).some((c: { url?: string }) => c.url?.trim())) miss.push('a channel link');
    if (!(p?.niches ?? []).length) miss.push('topics you post about');
    if (!p?.avg_views) miss.push('average views');
  } else {
    const p = (await pool.query('select business_name, contact_name, address from brand_profiles where user_id = $1', [user.id])).rows[0];
    if (!p?.business_name?.trim()) miss.push('business name');
    if (!p?.contact_name?.trim()) miss.push('contact person');
    if (!p?.address?.trim()) miss.push('business address');
  }
  return miss;
}

/** The person sends their verification form. A rejected account can fix its details and send again. */
export async function submitVerification(pool: Pool, user: SessionUser): Promise<void> {
  if (user.role === 'admin') throw forbidden();
  await withTransaction(pool, async (c) => {
    const u = (await c.query('select status from users where id = $1 for update', [user.id])).rows[0];
    if (u.status === 'approved') throw new DomainError('already_verified', 'your account is already verified', 409);
    const miss = await verificationGaps(c, user);
    if (miss.length) throw new DomainError('incomplete', `Add these first: ${miss.join(', ')}.`);
    await c.query(`update users set status = 'pending', verification_submitted_at = now() where id = $1`, [user.id]);
    await enqueue(c, user.id, 'user.verification_received');
    await writeAudit(c, { actorId: user.id, action: 'user.submit_verification', entity: 'user', entityId: user.id, before: { status: u.status }, after: { status: 'pending' } });
  });
}
