import type { Pool, PoolClient } from 'pg';
import { postTransaction, withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { DomainError, conflict, forbidden, notFound } from './errors.js';
import { brandWalletId, platformAccount } from './billing.js';
import type { SessionUser } from './auth.js';
import { enqueue } from './notify.js';


async function adjustReliability(c: PoolClient, creatorId: string, delta: number) {
  await c.query(
    `update creator_profiles set reliability_score = greatest(0, least(100, reliability_score + $2)) where user_id = $1`, [creatorId, delta]);
}

/** Creator asks to be paid for a task that reached its target. Admin then verifies the traffic. */
export async function requestClaim(pool: Pool, creator: SessionUser, taskId: string): Promise<string> {
  if (creator.role !== 'creator') throw forbidden('creators only');
  return withTransaction(pool, async (c) => {
    const r = await c.query(
      `select t.*, a.id as assignment_id from tasks t join task_assignments a on a.task_id = t.id and a.status = 'active' where t.id = $1 and a.creator_id = $2 for update of t`,
      [taskId, creator.id]);
    const t = r.rows[0];
    if (!t) throw notFound('task');
    if (t.status !== 'target_reached') throw conflict('target_not_reached', 'the target has not been reached yet');
    const ins = await c.query(
      `insert into claims (task_id, creator_id, delivered_views, target_views) values ($1,$2,$3,$4) returning id`,
      [taskId, creator.id, t.eligible_views, t.views_target]);
    await c.query(`update tasks set status = 'claim_requested' where id = $1`, [taskId]);
    await writeAudit(c, { actorId: creator.id, action: 'claim.request', entity: 'task', entityId: taskId });
    return ins.rows[0].id;
  });
}

/**
 * Run daily (and any time). Tasks whose deadline passed:
 *  - assigned but never claimed: a claim is raised for the views delivered, so admin can reduce or zero the reward;
 *  - never assigned: the task expires and the whole held budget goes back to the brand.
 */
export async function closeExpiredTasks(pool: Pool, now = new Date()): Promise<{ claimsCreated: number; releasedUnassigned: number }> {
  let claimsCreated = 0, releasedUnassigned = 0;
  const due = await pool.query(
    `select id, status from tasks where deadline_at <= $1 and status in ('posted','assigned','in_progress','target_reached') order by id`, [now]);
  for (const d of due.rows) {
    await withTransaction(pool, async (c) => {
      const t = (await c.query('select * from tasks where id = $1 for update', [d.id])).rows[0];
      if (!['posted', 'assigned', 'in_progress', 'target_reached'].includes(t.status)) return;
      if (t.status === 'posted') {
        await c.query(`update tasks set status = 'expired' where id = $1`, [t.id]);
        const camp = (await c.query('select * from campaigns where id = $1 for update', [t.campaign_id])).rows[0];
        await c.query(`update campaigns set status = 'cancelled' where id = $1`, [camp.id]);
        await c.query(`update subscriptions set campaigns_used = greatest(0, campaigns_used - 1) where id = $1`, [camp.subscription_id]);
        await releaseAll(c, camp, 'no creator assigned before deadline');
        releasedUnassigned++;
        return;
      }
      const a = (await c.query(`select creator_id from task_assignments where task_id = $1 and status = 'active'`, [t.id])).rows[0];
      await c.query(
        `insert into claims (task_id, creator_id, delivered_views, target_views, system_created) values ($1,$2,$3,$4,true) on conflict do nothing`,
        [t.id, a.creator_id, t.eligible_views, t.views_target]);
      await c.query(`update tasks set status = 'claim_requested' where id = $1`, [t.id]);
      claimsCreated++;
    });
  }
  return { claimsCreated, releasedUnassigned };
}

async function releaseAll(c: PoolClient, camp: { id: string; brand_id: string }, why: string) {
  const hold = (await c.query(`select id, balance_paise from accounts where kind = 'campaign_hold' and campaign_id = $1`, [camp.id])).rows[0];
  const bal = BigInt(hold.balance_paise);
  if (bal > 0n) {
    await postTransaction(c, {
      kind: 'hold_release', idempotencyKey: `campaign-release:${camp.id}`,
      entries: [{ accountId: hold.id, amountPaise: -bal }, { accountId: await brandWalletId(c, camp.brand_id), amountPaise: bal }],
      reference: { campaignId: camp.id, why },
    });
  }
}

export interface ClaimQuote { deliveryPct: number; rewardPaise: number; chargePaise: number; refundPaise: number; marginPaise: number; belowMinimum: boolean }

/**
 * The money rule. Delivery is capped at 100%. The brand pays budget x delivery and gets the rest back.
 * The creator earns reward x delivery; below the task's minimum delivery the reward is zero.
 * The platform keeps charge minus reward.
 */
export function quoteClaim(t: { delivered: number; target: number; rewardPaise: number; budgetPaise: number; minDeliveryPct: number }): ClaimQuote {
  const fraction = Math.min(1, t.delivered / t.target);
  const deliveryPct = Math.floor(fraction * 100);
  const belowMinimum = deliveryPct < t.minDeliveryPct;
  const chargePaise = Math.floor(t.budgetPaise * fraction);
  const rewardPaise = belowMinimum ? 0 : Math.floor(t.rewardPaise * fraction);
  return { deliveryPct, rewardPaise, chargePaise, refundPaise: t.budgetPaise - chargePaise, marginPaise: chargePaise - rewardPaise, belowMinimum };
}

export async function pendingClaims(pool: Pool, admin: SessionUser) {
  if (admin.role !== 'admin') throw forbidden();
  const r = await pool.query(
    `select cl.*, u.display_name, t.reward_paise as task_reward, t.min_delivery_pct, ca.title, ca.budget_paise, ca.brand_id, bp.business_name, cp.reliability_score,
            (select count(*) from claims o where o.creator_id = cl.creator_id and o.status = 'approved') as past_ok,
            (select count(*) from claims o where o.creator_id = cl.creator_id and o.status = 'rejected') as past_bad
       from claims cl join users u on u.id = cl.creator_id join tasks t on t.id = cl.task_id join campaigns ca on ca.id = t.campaign_id
       left join brand_profiles bp on bp.user_id = ca.brand_id left join creator_profiles cp on cp.user_id = cl.creator_id
      where cl.status = 'pending' order by cl.requested_at`);
  return r.rows.map((x) => ({
    id: x.id, taskId: x.task_id, title: x.title, creator: x.display_name, creatorId: x.creator_id, systemCreated: x.system_created,
    deliveredViews: x.delivered_views, targetViews: x.target_views, requestedAt: x.requested_at,
    brand: x.business_name ?? null, brandId: x.brand_id, reliability: x.reliability_score ?? null, pastApproved: Number(x.past_ok), pastRejected: Number(x.past_bad),
    quote: quoteClaim({ delivered: x.delivered_views, target: x.target_views, rewardPaise: Number(x.task_reward), budgetPaise: Number(x.budget_paise), minDeliveryPct: x.min_delivery_pct }),
  }));
}

/**
 * Admin decision on a claim. Approve pays out by the rule above in one balanced transaction.
 * Reject (reason required) returns the whole budget to the brand; `invalidTraffic` also drops the creator's reliability score.
 */
export async function decideClaim(
  pool: Pool, admin: SessionUser, claimId: string, decision: 'approve' | 'reject', reason?: string, invalidTraffic = false,
): Promise<ClaimQuote | null> {
  if (admin.role !== 'admin') throw forbidden();
  if (decision === 'reject' && !reason?.trim()) throw new DomainError('reason_required', 'a reason is required to reject');
  return withTransaction(pool, async (c) => {
    const cl = (await c.query('select * from claims where id = $1 for update', [claimId])).rows[0];
    if (!cl) throw notFound('claim');
    if (cl.status !== 'pending') throw conflict('not_pending', `claim is already ${cl.status}`);
    const t = (await c.query('select * from tasks where id = $1 for update', [cl.task_id])).rows[0];
    const camp = (await c.query('select * from campaigns where id = $1 for update', [t.campaign_id])).rows[0];
    const hold = (await c.query(`select id from accounts where kind = 'campaign_hold' and campaign_id = $1`, [camp.id])).rows[0].id;

    if (decision === 'reject') {
      await c.query(`update claims set status = 'rejected', decided_by = $2, decided_at = now(), reason = $3, reward_paise = 0, charge_paise = 0 where id = $1`, [claimId, admin.id, reason]);
      await c.query(`update tasks set status = 'rejected' where id = $1`, [t.id]);
      await c.query(`update task_assignments set status = 'completed' where task_id = $1 and status = 'active'`, [t.id]);
      await c.query(`update campaigns set status = 'cancelled' where id = $1`, [camp.id]);
      await releaseAll(c, camp, 'claim rejected');
      if (invalidTraffic) await adjustReliability(c, cl.creator_id, -15);
      await enqueue(c, cl.creator_id, 'claim.rejected', { title: camp.title, reason });
      await enqueue(c, camp.brand_id, 'campaign.cancelled', { title: camp.title, budgetPaise: String(camp.budget_paise) });
      await writeAudit(c, { actorId: admin.id, action: 'claim.reject', entity: 'claim', entityId: claimId, reason, after: { invalidTraffic } });
      return null;
    }

    const q = quoteClaim({ delivered: cl.delivered_views, target: cl.target_views, rewardPaise: Number(t.reward_paise), budgetPaise: Number(camp.budget_paise), minDeliveryPct: t.min_delivery_pct });
    const entries = [{ accountId: hold, amountPaise: -BigInt(camp.budget_paise) }];
    if (q.rewardPaise > 0) entries.push({ accountId: (await c.query(`select id from accounts where owner_user_id = $1 and kind = 'creator_wallet'`, [cl.creator_id])).rows[0].id, amountPaise: BigInt(q.rewardPaise) });
    if (q.marginPaise > 0) entries.push({ accountId: await platformAccount(c, 'platform_revenue'), amountPaise: BigInt(q.marginPaise) });
    if (q.refundPaise > 0) entries.push({ accountId: await brandWalletId(c, camp.brand_id), amountPaise: BigInt(q.refundPaise) });
    await postTransaction(c, {
      kind: 'reward_credit', idempotencyKey: `claim:${claimId}`, entries,
      reference: { claimId, taskId: t.id, campaignId: camp.id, ...q }, createdBy: admin.id,
    });
    await c.query(
      `update claims set status = 'approved', decided_by = $2, decided_at = now(), delivery_pct = $3, reward_paise = $4, charge_paise = $5, reason = $6 where id = $1`,
      [claimId, admin.id, q.deliveryPct, q.rewardPaise, q.chargePaise, reason ?? null]);
    await c.query(`update tasks set status = 'approved' where id = $1`, [t.id]);
    await c.query(`update task_assignments set status = 'completed' where task_id = $1 and status = 'active'`, [t.id]);
    await c.query(`update campaigns set status = 'completed' where id = $1`, [camp.id]);
    // Reliability: +3 full delivery on time, -5 partial above the minimum, -10 zero reward.
    await adjustReliability(c, cl.creator_id, q.belowMinimum ? -10 : q.deliveryPct >= 100 ? 3 : -5);
    await enqueue(c, cl.creator_id, 'claim.approved', { title: camp.title, rewardPaise: String(q.rewardPaise), deliveryPct: q.deliveryPct });
    await enqueue(c, camp.brand_id, 'campaign.completed', { title: camp.title, deliveredViews: cl.delivered_views, targetViews: cl.target_views, chargePaise: String(q.chargePaise), refundPaise: String(q.refundPaise) });
    await writeAudit(c, { actorId: admin.id, action: 'claim.approve', entity: 'claim', entityId: claimId, after: q });
    return q;
  });
}

