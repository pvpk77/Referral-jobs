import type { Pool } from 'pg';
import { forbidden } from './errors.js';
import { istParts } from './window.js';
import { creatorTasks } from './campaigns.js';
import { taskStats } from './tracking.js';
import type { SessionUser } from './auth.js';

const shortName = (n: string) => { const p = n.trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1]!.charAt(0)}.` : p[0]; };

/** Start and end of the current Indian-time month as UTC instants. */
export function istMonthRange(now: Date) {
  const { year, month } = istParts(now);
  const start = new Date(Date.UTC(year, month - 1, 1) - 5.5 * 3600_000);
  const end = new Date(Date.UTC(year, month, 1) - 5.5 * 3600_000);
  return { start, end };
}

/** Monthly leaderboard by approved earnings. Creators can opt out. Shows first name and last initial only. */
export async function leaderboard(pool: Pool, viewer: SessionUser, now = new Date(), limit = 20) {
  const { start, end } = istMonthRange(now);
  const r = await pool.query(
    `select u.id, u.display_name, sum(cl.reward_paise)::bigint as earned, count(*)::int as tasks
       from claims cl join users u on u.id = cl.creator_id join creator_profiles cp on cp.user_id = u.id
      where cl.status = 'approved' and cl.decided_at >= $1 and cl.decided_at < $2 and not cp.leaderboard_opt_out and cl.reward_paise > 0
      group by u.id, u.display_name order by earned desc, u.display_name`, [start, end]);
  const rows = r.rows.map((x, i) => ({ rank: i + 1, id: x.id as string, name: shortName(x.display_name), earnedPaise: Number(x.earned), tasks: x.tasks as number }));
  const me = rows.find((x) => x.id === viewer.id);
  return {
    month: `${istParts(now).year}-${String(istParts(now).month).padStart(2, '0')}`,
    top: rows.slice(0, limit).map(({ id, ...x }) => ({ ...x, isMe: id === viewer.id })),
    me: me ? { rank: me.rank, earnedPaise: me.earnedPaise } : null,
  };
}

export async function setLeaderboardOptOut(pool: Pool, creator: SessionUser, optOut: boolean) {
  if (creator.role !== 'creator') throw forbidden();
  await pool.query('update creator_profiles set leaderboard_opt_out = $2 where user_id = $1', [creator.id, optOut]);
}

/** Pending (still being earned), approved (in the wallet, including money held for a payout), paid (sent to the bank). */
export async function creatorEarnings(pool: Pool, creator: SessionUser) {
  if (creator.role !== 'creator') throw forbidden();
  const pending = await pool.query(
    `select coalesce(sum(t.reward_paise), 0) as s from task_assignments a join tasks t on t.id = a.task_id
      where a.creator_id = $1 and a.status = 'active'`, [creator.id]);
  const acc = await pool.query(`select kind, balance_paise from accounts where owner_user_id = $1 and kind in ('creator_wallet', 'redemption_hold')`, [creator.id]);
  const bal = (k: string) => Number(acc.rows.find((x) => x.kind === k)?.balance_paise ?? 0);
  const paid = await pool.query(`select coalesce(sum(amount_paise), 0) as s from redemption_requests where user_id = $1 and status = 'paid'`, [creator.id]);
  const prof = await pool.query('select reliability_score, profile_strength, leaderboard_opt_out from creator_profiles where user_id = $1', [creator.id]);
  return {
    pendingPaise: Number(pending.rows[0].s),
    availablePaise: bal('creator_wallet'),
    inPayoutPaise: bal('redemption_hold'),
    paidPaise: Number(paid.rows[0].s),
    reliabilityScore: prof.rows[0].reliability_score as number,
    profileStrength: prof.rows[0].profile_strength as number,
    leaderboardOptOut: prof.rows[0].leaderboard_opt_out as boolean,
  };
}

/** One task as its creator sees it, with the traffic breakdown. */
export async function creatorTaskDetail(pool: Pool, creator: SessionUser, taskId: string, baseUrl: string) {
  const all = await creatorTasks(pool, creator, baseUrl);
  const task = all.find((t) => t.taskId === taskId);
  if (!task) throw forbidden();
  return { task, stats: await taskStats(pool, taskId) };
}

export interface StatementRow { id: string; at: string; kind: 'reward' | 'below_min' | 'claim_rejected' | 'payout_requested' | 'payout_paid' | 'payout_failed' | 'payout_rejected'; title: string; amountPaise: number; note: string | null }

/** Every rupee in and out: approved rewards, then payouts and what happened to them. Newest first. */
export async function creatorStatement(pool: Pool, creator: SessionUser) {
  if (creator.role !== 'creator') throw forbidden();
  const claims = await pool.query(
    `select cl.id, cl.status, cl.reward_paise, cl.delivery_pct, cl.reason, coalesce(cl.decided_at, cl.requested_at) as at, c.title, t.min_delivery_pct
       from claims cl join tasks t on t.id = cl.task_id join campaigns c on c.id = t.campaign_id where cl.creator_id = $1 and cl.status in ('approved','rejected')`, [creator.id]);
  const reds = await pool.query(`select id, amount_paise, status, created_at, paid_at, payout_reference, reason from redemption_requests where user_id = $1`, [creator.id]);
  const rows: StatementRow[] = [
    ...claims.rows.map((x): StatementRow => x.status === 'approved' && Number(x.reward_paise) === 0
      ? { id: `c${x.id}`, at: x.at, kind: 'below_min', title: x.title, amountPaise: 0, note: `Delivered ${x.delivery_pct}%, under the ${x.min_delivery_pct}% minimum, so no reward` }
      : x.status === 'approved'
      ? { id: `c${x.id}`, at: x.at, kind: 'reward', title: x.title, amountPaise: Number(x.reward_paise), note: `${x.delivery_pct}% of the target delivered` }
      : { id: `c${x.id}`, at: x.at, kind: 'claim_rejected', title: x.title, amountPaise: 0, note: x.reason }),
    ...reds.rows.map((x): StatementRow => {
      const kind = x.status === 'paid' ? 'payout_paid' : x.status === 'failed' ? 'payout_failed' : x.status === 'rejected' ? 'payout_rejected' : 'payout_requested';
      return { id: `r${x.id}`, at: x.paid_at ?? x.created_at, kind, title: 'Payout', amountPaise: Number(x.amount_paise),
        note: kind === 'payout_paid' ? `Reference ${x.payout_reference}` : kind === 'payout_failed' ? `Transfer failed, money returned. ${x.reason ?? ''}`.trim() : kind === 'payout_rejected' ? `Not approved, money returned. ${x.reason ?? ''}`.trim() : x.status === 'approved' ? 'Approved, waiting to be paid' : 'Waiting for a decision' };
    }),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  const earned = rows.filter((r) => r.kind === 'reward').reduce((s, r) => s + r.amountPaise, 0);
  const paid = rows.filter((r) => r.kind === 'payout_paid').reduce((s, r) => s + r.amountPaise, 0);
  return { earnedPaise: earned, paidPaise: paid, rows };
}
