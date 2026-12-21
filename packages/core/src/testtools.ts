import type { Pool } from 'pg';
import { withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { notFound, conflict } from './errors.js';
import { forbidden } from './errors.js';
import type { SessionUser } from './auth.js';
const requireRole = (u: SessionUser, role: 'admin') => { if (u.role !== role) throw forbidden(`${role}s only`); };
import { runDailyJobs } from './admin.js';

/**
 * Staging helpers so the whole money flow can be tried without real traffic.
 * The API only exposes them when ENABLE_TEST_TOOLS=true. Never turn that on for real customers.
 */

/** Add counted views to a running task, as if real visitors had used the creator's link. */
export async function simulateViews(pool: Pool, admin: SessionUser, taskId: string, count: number) {
  requireRole(admin, 'admin');
  return withTransaction(pool, async (c) => {
    const t = (await c.query(
      `select t.id, t.status, t.views_target, t.eligible_views, t.deadline_at, l.id as link_id
         from tasks t join task_assignments a on a.task_id = t.id and a.status = 'active' left join tracking_links l on l.assignment_id = a.id
        where t.id = $1 for update of t`, [taskId])).rows[0];
    if (!t) throw notFound('running task');
    if (!['assigned', 'in_progress'].includes(t.status) || new Date(t.deadline_at).getTime() <= Date.now()) throw conflict('not_running', 'This task is not running.');
    const room = t.views_target - t.eligible_views;
    const n = Math.max(0, Math.min(Math.floor(count), room));
    if (n === 0) throw conflict('target_met', 'This task has already reached its target.');
    await c.query(
      `insert into view_events (task_id, link_id, visitor_hash, country, is_bot, eligible, reason, created_at)
       select $1, $2, md5(random()::text || g::text), 'IN', false, true, null, now() - (random() * interval '20 hours') from generate_series(1, $3) g`, [taskId, t.link_id, n]);
    const total = t.eligible_views + n;
    await c.query('update tasks set eligible_views = $2, status = $3 where id = $1', [taskId, total, total >= t.views_target ? 'target_reached' : 'in_progress']);
    await writeAudit(c, { actorId: admin.id, action: 'task.test_views', entity: 'task', entityId: taskId, after: { added: n, total }, reason: 'Test tool' });
    return { added: n, total, targetReached: total >= t.views_target };
  });
}

/** Move a running task's deadline to now and run the daily checks, so its claim appears straight away. */
export async function endTaskNow(pool: Pool, admin: SessionUser, taskId: string) {
  requireRole(admin, 'admin');
  await withTransaction(pool, async (c) => {
    const r = await c.query(`update tasks set deadline_at = now() - interval '1 minute' where id = $1 and status in ('assigned','in_progress') returning id`, [taskId]);
    if (!r.rowCount) throw conflict('not_running', 'This task is not running.');
    await writeAudit(c, { actorId: admin.id, action: 'task.test_end', entity: 'task', entityId: taskId, reason: 'Test tool' });
  });
  return runDailyJobs(pool);
}

/** Demo only: spread every recorded visit over the last few days (busier in the evening, India time), so charts look like real use. */
export async function spreadHistory(pool: Pool, admin: SessionUser, days: number) {
  requireRole(admin, 'admin');
  return withTransaction(pool, async (c) => {
    const r = await c.query(
      `with moved as (
         select v.id, now() - (power(random(), 1.5) * $1 * interval '1 day') as at from view_events v)
       update view_events v set created_at = case
           when extract(hour from m.at at time zone 'Asia/Kolkata') < 8 and m.at + interval '11 hours' < now() then m.at + interval '11 hours'
           else m.at end
         from moved m where m.id = v.id`, [days]);
    await c.query(`update task_assignments a set created_at = least(a.created_at, x.first - interval '2 hours')
                     from (select task_id, min(created_at) as first from view_events group by 1) x where x.task_id = a.task_id`);
    await c.query(`update tasks t set created_at = least(t.created_at, x.first - interval '3 hours')
                     from (select task_id, min(created_at) as first from view_events group by 1) x where x.task_id = t.id`);
    await writeAudit(c, { actorId: admin.id, action: 'task.test_spread', entity: 'task', after: { days, moved: r.rowCount }, reason: 'Test tool' });
    return { moved: r.rowCount };
  });
}
