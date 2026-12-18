import type { Pool } from 'pg';
import { forbidden } from './errors.js';
import { istParts } from './window.js';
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
