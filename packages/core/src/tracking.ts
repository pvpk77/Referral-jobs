import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { withTransaction } from '@rj/db';
import { getSetting } from './settings.js';

const BOT_UA = /bot|crawl|spider|slurp|headless|curl|wget|python-requests|httpclient|facebookexternalhit|preview|monitor|scrapy|go-http/i;

export interface ClickInput { ip: string; userAgent: string; country?: string | null }
export interface ClickResult { targetUrl: string; counted: boolean; reason?: string }

/**
 * Record one click on a tracking link. Everything is stored; only a first visit from a real person in an
 * allowed country, on a live task that has not reached its target, counts as an eligible view.
 * Returns null when the code is unknown.
 */
export async function recordClick(pool: Pool, code: string, click: ClickInput, now = new Date()): Promise<ClickResult | null> {
  const salt = await getSetting<string>(pool, 'visitor_salt', 'salt');
  const allowed = await getSetting<string[]>(pool, 'allowed_countries', ['IN']);
  const visitor = createHash('sha256').update(`${salt}|${click.ip}|${click.userAgent}`).digest('hex');
  const country = click.country?.toUpperCase() || null;

  return withTransaction(pool, async (c) => {
    const l = await c.query(
      `select l.id as link_id, t.id as task_id, t.status, t.views_target, t.deadline_at, ca.target_url
         from tracking_links l join task_assignments a on a.id = l.assignment_id and a.status = 'active'
         join tasks t on t.id = a.task_id join campaigns ca on ca.id = t.campaign_id
        where l.code = $1`, [code]);
    const row = l.rows[0];
    if (!row) return null;

    let eligible = false;
    let reason: string | undefined;
    const isBot = BOT_UA.test(click.userAgent) || click.userAgent.trim() === '';
    if (row.status === 'target_reached') reason = 'target_met';
    else if (!['assigned', 'in_progress'].includes(row.status) || row.deadline_at.getTime() <= now.getTime()) reason = 'closed';
    else if (isBot) reason = 'bot';
    else if (country && !allowed.includes(country)) reason = 'geo';

    if (!reason) {
      // Lock the task row so the cap is exact even with many clicks at once.
      const t = (await c.query('select eligible_views, views_target, status from tasks where id = $1 for update', [row.task_id])).rows[0];
      if (t.eligible_views >= t.views_target) reason = 'target_met';
      else {
        const bucket = Math.floor(now.getTime() / 86400_000);
        const d = await c.query(
          `insert into view_dedupe (task_id, visitor_hash, day_bucket) values ($1, $2, $3) on conflict do nothing`, [row.task_id, visitor, bucket]);
        if (!d.rowCount) reason = 'duplicate';
        else {
          eligible = true;
          const done = t.eligible_views + 1 >= t.views_target;
          await c.query(`update tasks set eligible_views = eligible_views + 1, status = $2 where id = $1`, [row.task_id, done ? 'target_reached' : 'in_progress']);
        }
      }
    }
    await c.query(
      `insert into view_events (task_id, link_id, visitor_hash, country, is_bot, eligible, reason, created_at) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [row.task_id, row.link_id, visitor, country, isBot, eligible, reason ?? null, now]);
    return { targetUrl: row.target_url as string, counted: eligible, reason };
  });
}

export interface TaskStats { clicks: number; totalViews: number; eligibleViews: number; byDay: { day: string; clicks: number; eligible: number }[]; byHour: { h: string; clicks: number; eligible: number }[]; reasons: Record<string, number>; lastViewAt: string | null; today: number }

/** Clicks (everything), total views (real people, bots removed) and eligible views (counted toward the target). */
export async function taskStats(pool: Pool, taskId: string): Promise<TaskStats> {
  const t = await pool.query(
    `select count(*)::int as clicks, count(*) filter (where not is_bot)::int as views, count(*) filter (where eligible)::int as eligible from view_events where task_id = $1`, [taskId]);
  const d = await pool.query(
    `select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, count(*)::int as clicks, count(*) filter (where eligible)::int as eligible
       from view_events where task_id = $1 group by 1 order by 1`, [taskId]);
  const r = await pool.query(`select coalesce(reason, 'eligible') as reason, count(*)::int as n from view_events where task_id = $1 group by 1`, [taskId]);
  // The last 48 hours, hour by hour, so a running task shows movement within the day.
  const start = new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000 - 47 * 3_600_000);
  const h = await pool.query(
    `select floor(extract(epoch from created_at) / 3600)::bigint as h, count(*)::int as clicks, count(*) filter (where eligible)::int as eligible
       from view_events where task_id = $1 and created_at >= $2 group by 1`, [taskId, start]);
  const byHour = Array.from({ length: 48 }, (_, i) => ({ h: new Date(start.getTime() + i * 3_600_000).toISOString(), clicks: 0, eligible: 0 }));
  for (const x of h.rows) { const row = byHour.find((b) => b.h === new Date(Number(x.h) * 3_600_000).toISOString()); if (row) { row.clicks = x.clicks; row.eligible = x.eligible; } }
  const ist = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const lt = (await pool.query(
    `select max(created_at) filter (where eligible) as last, count(*) filter (where eligible and created_at >= $2)::int as today from view_events where task_id = $1`,
    [taskId, new Date(Date.parse(`${ist}T00:00:00Z`) - 330 * 60_000)])).rows[0];
  return {
    clicks: t.rows[0].clicks, totalViews: t.rows[0].views, eligibleViews: t.rows[0].eligible,
    byDay: d.rows, byHour, reasons: Object.fromEntries(r.rows.map((x) => [x.reason, x.n])),
    lastViewAt: lt.last ? new Date(lt.last).toISOString() : null, today: lt.today,
  };
}

/** Delete raw click rows older than the retention period. Counters on tasks are untouched. */
export async function pruneViewEvents(pool: Pool, olderThanDays = 90, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - olderThanDays * 86400_000);
  const r = await pool.query('delete from view_events where created_at < $1', [cutoff]);
  await pool.query('delete from view_dedupe where day_bucket < $1', [Math.floor(cutoff.getTime() / 86400_000)]);
  return r.rowCount ?? 0;
}
