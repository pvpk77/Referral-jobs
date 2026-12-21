import type { Pool } from 'pg';
import type { SessionUser } from './auth.js';
import { forbidden } from './errors.js';
import { brandCampaigns, creatorTasks } from './campaigns.js';
import { creatorEarnings, istMonthRange, leaderboard } from './creators.js';

const DAY = 86_400_000;
const IST = 330 * 60_000;
/** YYYY-MM-DD of a moment, in India time. */
const istDay = (d: Date) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
/** Midnight today, India time, as a real moment. */
const istMidnight = (now: Date) => new Date(Date.parse(`${istDay(now)}T00:00:00Z`) - IST);

export interface Pace {
  /** done: target reached; ahead: on course for 100%; close: on course to pass the minimum but not 100%; behind: on course to miss the minimum; waiting: not started */
  state: 'done' | 'ahead' | 'close' | 'behind' | 'waiting' | 'ended';
  /** Where the task will end at the recent rate, as a percent of the target. */
  projectedPct: number;
  /** Counted views a day still needed to reach the target by the deadline. */
  needPerDay: number;
  /** Counted views a day over the last three days. */
  ratePerDay: number;
  daysLeft: number;
}

interface Live { today: number; lastAt: string | null; recent: number; spark: number[] }

/** Counted views today, the latest one, the last three days and a 7-day sparkline for each task. */
async function liveFor(pool: Pool, taskIds: string[], now: Date): Promise<Map<string, Live>> {
  const out = new Map<string, Live>();
  if (!taskIds.length) return out;
  const mid = istMidnight(now);
  const r = await pool.query(
    `select task_id, count(*) filter (where eligible and created_at >= $2)::int as today, max(created_at) filter (where eligible) as last,
            count(*) filter (where eligible and created_at >= $3)::int as recent
       from view_events where task_id = any($1::uuid[]) and created_at <= $4 group by task_id`,
    [taskIds, mid, new Date(now.getTime() - 3 * DAY), now]);
  const days = Array.from({ length: 7 }, (_, i) => istDay(new Date(now.getTime() - (6 - i) * DAY)));
  const s = await pool.query(
    `select task_id, to_char((created_at at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD') as d, count(*)::int as n
       from view_events where task_id = any($1::uuid[]) and eligible and created_at >= $2 and created_at <= $3 group by 1, 2`,
    [taskIds, new Date(Date.parse(`${days[0]}T00:00:00Z`) - IST), now]);
  for (const id of taskIds) out.set(id, { today: 0, lastAt: null, recent: 0, spark: days.map(() => 0) });
  for (const x of r.rows) Object.assign(out.get(x.task_id)!, { today: x.today, lastAt: x.last ? new Date(x.last).toISOString() : null, recent: x.recent });
  for (const x of s.rows) { const i = days.indexOf(x.d); if (i >= 0) out.get(x.task_id)!.spark[i] = x.n; }
  return out;
}

/** Counted views and all visits per day (14 days) and per hour (24 hours) across some tasks. */
async function seriesFor(pool: Pool, taskIds: string[], now: Date) {
  const days = Array.from({ length: 14 }, (_, i) => istDay(new Date(now.getTime() - (13 - i) * DAY)));
  const hourStart = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000 - 23 * 3_600_000);
  const hours = Array.from({ length: 24 }, (_, i) => new Date(hourStart.getTime() + i * 3_600_000).toISOString());
  const byDay = days.map((d) => ({ d, counted: 0, visits: 0 }));
  const byHour = hours.map((h) => ({ h, counted: 0, visits: 0 }));
  if (taskIds.length) {
    const d = await pool.query(
      `select to_char((created_at at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD') as d, count(*) filter (where eligible)::int as c, count(*)::int as v
         from view_events where task_id = any($1::uuid[]) and created_at >= $2 and created_at <= $3 group by 1`,
      [taskIds, new Date(Date.parse(`${days[0]}T00:00:00Z`) - IST), now]);
    for (const x of d.rows) { const row = byDay.find((r) => r.d === x.d); if (row) { row.counted = x.c; row.visits = x.v; } }
    const h = await pool.query(
      `select floor(extract(epoch from created_at) / 3600)::bigint as h, count(*) filter (where eligible)::int as c, count(*)::int as v
         from view_events where task_id = any($1::uuid[]) and created_at >= $2 and created_at <= $3 group by 1`,
      [taskIds, hourStart, now]);
    for (const x of h.rows) { const iso = new Date(Number(x.h) * 3_600_000).toISOString(); const row = byHour.find((r) => r.h === iso); if (row) { row.counted = x.c; row.visits = x.v; } }
  }
  return { byDay, byHour };
}

/** How a running task is doing against its deadline, from the last three days of counted views. */
export function paceOf(t: { eligibleViews: number; viewsTarget: number; minDeliveryPct: number; deadlineAt: string | null; startedAt?: string | null; status: string }, recent: number, now: Date): Pace {
  const target = Math.max(1, t.viewsTarget);
  const left = Math.max(0, target - t.eligibleViews);
  const daysLeft = t.deadlineAt ? Math.max(0, (new Date(t.deadlineAt).getTime() - now.getTime()) / DAY) : 0;
  const since = t.startedAt ? Math.max(0.25, Math.min(3, (now.getTime() - new Date(t.startedAt).getTime()) / DAY)) : 3;
  const ratePerDay = recent / since;
  const projected = t.eligibleViews + ratePerDay * daysLeft;
  const projectedPct = Math.min(999, Math.round((projected / target) * 100));
  const needPerDay = left === 0 ? 0 : Math.ceil(left / Math.max(daysLeft, 0.5));
  const base = { projectedPct, needPerDay, ratePerDay: Math.round(ratePerDay), daysLeft: Math.round(daysLeft * 10) / 10 };
  if (t.eligibleViews >= target) return { state: 'done', ...base, projectedPct: Math.max(100, projectedPct) };
  if (!['assigned', 'in_progress'].includes(t.status)) return { state: 'ended', ...base };
  if (t.eligibleViews === 0 && recent === 0) return { state: 'waiting', ...base };
  return { state: projectedPct >= 100 ? 'ahead' : projectedPct >= t.minDeliveryPct ? 'close' : 'behind', ...base };
}

/** What the creator would earn if the task ended now: nothing below the minimum, otherwise the share delivered. */
export const earningNow = (reward: number, eligible: number, target: number, minPct: number) => {
  const pct = Math.min(100, Math.floor((eligible * 100) / Math.max(1, target)));
  return pct < minPct ? 0 : Math.floor((reward * pct) / 100);
};

/** Everything the creator's home screen shows, in one call it can repeat every half minute. */
export async function creatorDashboard(pool: Pool, creator: SessionUser, baseUrl: string, now = new Date()) {
  if (creator.role !== 'creator') throw forbidden();
  const tasks = await creatorTasks(pool, creator, baseUrl);
  const ids = tasks.map((t) => t.taskId);
  const started = new Map((await pool.query(`select task_id, created_at from task_assignments where creator_id = $1`, [creator.id])).rows.map((x) => [x.task_id as string, new Date(x.created_at).toISOString()]));
  const live = await liveFor(pool, ids, now);
  const { byDay, byHour } = await seriesFor(pool, ids, now);
  const earn = await creatorEarnings(pool, creator);
  const month = istMonthRange(now); const prev = istMonthRange(new Date(month.start.getTime() - DAY));
  const m = (await pool.query(
    `select coalesce(sum(reward_paise) filter (where decided_at >= $2 and decided_at < $3), 0) as this, coalesce(sum(reward_paise) filter (where decided_at >= $4 and decided_at < $2), 0) as last
       from claims where creator_id = $1 and status = 'approved'`, [creator.id, month.start, month.end, prev.start])).rows[0];
  const board = await leaderboard(pool, creator, now, 3);
  return {
    now: now.toISOString(),
    earnings: { ...earn, monthPaise: Number(m.this), lastMonthPaise: Number(m.last) },
    todayViews: [...live.values()].reduce((a, x) => a + x.today, 0),
    rank: board.me?.rank ?? null, rankedCreators: board.top.length,
    byDay, byHour,
    tasks: tasks.map((t) => {
      const l = live.get(t.taskId)!;
      return { ...t, today: l.today, lastViewAt: l.lastAt, spark: l.spark, startedAt: started.get(t.taskId) ?? null,
        earningNowPaise: earningNow(t.rewardPaise, t.eligibleViews, t.viewsTarget, t.minDeliveryPct),
        pace: paceOf({ ...t, startedAt: started.get(t.taskId) ?? null }, l.recent, now) };
    }),
  };
}

/** Everything the brand's home screen shows, in one call it can repeat every half minute. */
export async function brandDashboard(pool: Pool, brand: SessionUser, now = new Date()) {
  if (brand.role !== 'brand') throw forbidden();
  const camps = await brandCampaigns(pool, brand);
  const withTask = camps.filter((c) => c.task);
  const ids = withTask.map((c) => c.task!.id as string);
  const meta = ids.length ? (await pool.query(
    `select t.id, t.min_delivery_pct, a.created_at as started, u.display_name as creator
       from tasks t left join lateral (select creator_id, created_at from task_assignments where task_id = t.id order by created_at desc limit 1) a on true
       left join users u on u.id = a.creator_id where t.id = any($1::uuid[])`, [ids])).rows : [];
  const metaOf = new Map(meta.map((x) => [x.id as string, x]));
  const live = await liveFor(pool, ids, now);
  const { byDay, byHour } = await seriesFor(pool, ids, now);
  const q = ids.length ? (await pool.query(
    `select coalesce(reason, 'eligible') as r, count(*)::int as n from view_events where task_id = any($1::uuid[]) and created_at <= $2 group by 1`, [ids, now])).rows : [];
  const reasons = Object.fromEntries(q.map((x) => [x.r as string, x.n as number]));
  const total = Object.values(reasons).reduce((a, n) => a + n, 0);
  const finished = camps.filter((c) => c.result);
  const chargedPaise = finished.reduce((a, c) => a + c.result!.chargePaise, 0);
  const finishedViews = finished.reduce((a, c) => a + (c.task?.eligibleViews ?? 0), 0);
  const running = camps.filter((c) => c.task && ['assigned', 'in_progress', 'target_reached'].includes(c.task.status as string));
  const offerBudget = running.reduce((a, c) => a + c.budgetPaise, 0); const offerViews = running.reduce((a, c) => a + c.viewsTarget, 0);
  return {
    now: now.toISOString(),
    delivered: camps.reduce((a, c) => a + (c.task?.eligibleViews ?? 0), 0),
    todayViews: [...live.values()].reduce((a, x) => a + x.today, 0),
    quality: { total, counted: reasons.eligible ?? 0, repeats: reasons.duplicate ?? 0, bots: reasons.bot ?? 0, otherCountries: reasons.country ?? reasons.geo ?? 0, late: (reasons.target_met ?? 0) + (reasons.deadline ?? 0) + (reasons.expired ?? 0) },
    spend: { chargedPaise, finishedViews, paidPer1000Paise: finishedViews ? Math.round((chargedPaise * 1000) / finishedViews) : null, offerPer1000Paise: offerViews ? Math.round((offerBudget * 1000) / offerViews) : null },
    byDay, byHour,
    campaigns: camps.map((c) => {
      const tid = c.task?.id as string | undefined; const l = tid ? live.get(tid)! : null; const mt = tid ? metaOf.get(tid) : undefined;
      const t = c.task ? { eligibleViews: c.task.eligibleViews as number, viewsTarget: c.viewsTarget, minDeliveryPct: (mt?.min_delivery_pct as number) ?? 30, deadlineAt: c.task.deadlineAt as string | null, startedAt: mt?.started ? new Date(mt.started).toISOString() : null, status: c.task.status as string } : null;
      return { ...c, today: l?.today ?? 0, lastViewAt: l?.lastAt ?? null, spark: l?.spark ?? [], creator: (mt?.creator as string | null) ?? null,
        pace: t && t.status !== 'posted' ? paceOf(t, l?.recent ?? 0, now) : null };
    }),
  };
}
