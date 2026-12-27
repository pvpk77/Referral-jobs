import type { Pool, PoolClient } from 'pg';
import { withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { DomainError, conflict, forbidden, notFound } from './errors.js';
import type { SessionUser } from './auth.js';
import { enqueue } from './notify.js';
import { mediaUrl } from './uploads.js';

/** Statuses where views can still change. A pending claim takes the new number too. */
const OPEN = ['assigned', 'in_progress', 'target_reached', 'claim_requested'];
const MAX_VIEWS = 50_000_000;
const MAX_POSTS = 5;

const PLATFORMS: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, 'Instagram'], [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'], [/(^|\.)facebook\.com$|(^|\.)fb\.watch$/, 'Facebook'],
  [/(^|\.)(x\.com|twitter\.com)$/, 'X'], [/(^|\.)linkedin\.com$/, 'LinkedIn'], [/(^|\.)threads\.net$/, 'Threads'], [/(^|\.)snapchat\.com$/, 'Snapchat'],
  [/(^|\.)sharechat\.com$/, 'ShareChat'], [/(^|\.)moj(app)?\.(com|in)$/, 'Moj'], [/(^|\.)t\.me$|(^|\.)telegram\.(me|org)$/, 'Telegram'], [/(^|\.)whatsapp\.com$/, 'WhatsApp'],
];
export function platformOf(url: string): string | null {
  try { const h = new URL(url).hostname.toLowerCase().replace(/^www\.|^m\./, ''); return PLATFORMS.find(([re]) => re.test(h))?.[1] ?? null; } catch { return null; }
}
function cleanUrl(raw: string): string {
  const s = raw.trim();
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { throw new DomainError('bad_url', 'Paste the full link to your post.'); }
  if (!['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.')) throw new DomainError('bad_url', 'Paste the full link to your post.');
  if (s.length > 500) throw new DomainError('bad_url', 'That link is too long.');
  return u.toString();
}

async function creatorTask(c: PoolClient | Pool, creatorId: string, taskId: string) {
  const r = await c.query(
    `select t.* from tasks t join task_assignments a on a.task_id = t.id and a.status = 'active' where t.id = $1 and a.creator_id = $2`, [taskId, creatorId]);
  if (!r.rows[0]) throw notFound('task');
  return r.rows[0];
}

/** The creator adds the link of the post they made for this task. */
export async function addPostLink(pool: Pool, creator: SessionUser, taskId: string, rawUrl: string) {
  if (creator.role !== 'creator') throw forbidden('creators only');
  const url = cleanUrl(rawUrl);
  return withTransaction(pool, async (c) => {
    const t = await creatorTask(c, creator.id, taskId);
    if (!OPEN.includes(t.status)) throw conflict('task_closed', 'This task has ended.');
    const n = Number((await c.query('select count(*) n from task_posts where task_id = $1', [taskId])).rows[0].n);
    if (n >= MAX_POSTS) throw conflict('too_many_posts', `You can add up to ${MAX_POSTS} post links.`);
    const r = await c.query(
      `insert into task_posts (task_id, creator_id, url, platform) values ($1,$2,$3,$4) on conflict (task_id, url) do nothing returning id`,
      [taskId, creator.id, url, platformOf(url)]);
    if (!r.rowCount) throw conflict('duplicate_post', 'You already added this link.');
    await writeAudit(c, { actorId: creator.id, action: 'task.post_added', entity: 'task', entityId: taskId, after: { url } });
    return r.rows[0].id as string;
  });
}

export async function removePostLink(pool: Pool, creator: SessionUser, taskId: string, postId: string) {
  if (creator.role !== 'creator') throw forbidden('creators only');
  const t = await creatorTask(pool, creator.id, taskId);
  if (!OPEN.includes(t.status)) throw conflict('task_closed', 'This task has ended.');
  await pool.query('delete from task_posts where id = $1 and task_id = $2 and creator_id = $3', [postId, taskId, creator.id]);
}

/** The creator reports the total views their post(s) have now, with a screenshot. One report waits at a time. */
export async function submitViewReport(pool: Pool, creator: SessionUser, taskId: string, input: { views: number; proofKey: string; note?: string }) {
  if (creator.role !== 'creator') throw forbidden('creators only');
  const views = Math.floor(Number(input.views));
  if (!Number.isFinite(views) || views < 1 || views > MAX_VIEWS) throw new DomainError('bad_views', 'Enter the number of views your post has now.');
  return withTransaction(pool, async (c) => {
    const t = await creatorTask(c, creator.id, taskId);
    if (!OPEN.includes(t.status)) throw conflict('task_closed', 'This task has ended.');
    const posts = Number((await c.query('select count(*) n from task_posts where task_id = $1', [taskId])).rows[0].n);
    if (!posts) throw conflict('no_post', 'Add the link to your post first.');
    const proof = await c.query(`select 1 from uploads where key = $1 and user_id = $2 and kind = 'proof'`, [input.proofKey, creator.id]);
    if (!proof.rowCount) throw new DomainError('no_proof', 'Add a screenshot that shows the views.');
    const r = await c.query(
      `insert into view_reports (task_id, creator_id, submitted_by, views, proof_key, note) values ($1,$2,$2,$3,$4,$5)
       on conflict do nothing returning id`,
      [taskId, creator.id, views, input.proofKey, input.note?.trim().slice(0, 500) || null]);
    if (!r.rowCount) throw conflict('report_pending', 'You already sent a count. We will check it first.');
    await writeAudit(c, { actorId: creator.id, action: 'views.reported', entity: 'task', entityId: taskId, after: { views } });
    return r.rows[0].id as string;
  });
}

/** Moves the task's reported views to `next` and keeps eligible views, the status and any pending claim in step. */
async function applyReported(c: PoolClient, taskId: string, next: number) {
  const t = (await c.query('select * from tasks where id = $1 for update', [taskId])).rows[0];
  if (!t) throw notFound('task');
  if (!OPEN.includes(t.status)) throw conflict('task_closed', 'This task has ended, so its views can no longer change.');
  const delta = next - Number(t.reported_views);
  const eligible = Math.max(0, Number(t.eligible_views) + delta);
  let status = t.status as string;
  if (['assigned', 'in_progress', 'target_reached'].includes(status)) status = eligible >= t.views_target ? 'target_reached' : eligible > 0 ? 'in_progress' : status;
  await c.query('update tasks set reported_views = $2, eligible_views = $3, status = $4 where id = $1', [taskId, next, eligible, status]);
  if (status === 'claim_requested') await c.query(`update claims set delivered_views = $2 where task_id = $1 and status = 'pending'`, [taskId, eligible]);
  return { before: Number(t.eligible_views), after: eligible };
}

/** Admin approves a report (optionally with a corrected number) or rejects it with a reason. */
export async function decideViewReport(pool: Pool, admin: SessionUser, reportId: string, d: { decision: 'approve' | 'reject'; views?: number; reason?: string }) {
  if (admin.role !== 'admin') throw forbidden('admins only');
  return withTransaction(pool, async (c) => {
    const r = (await c.query('select * from view_reports where id = $1 for update', [reportId])).rows[0];
    if (!r) throw notFound('report');
    if (r.status !== 'pending') throw conflict('already_decided', 'This report was already checked.');
    const title = (await c.query('select ca.title from tasks t join campaigns ca on ca.id = t.campaign_id where t.id = $1', [r.task_id])).rows[0]?.title as string;
    if (d.decision === 'reject') {
      if (!d.reason?.trim()) throw new DomainError('reason_required', 'Say why, so the creator can fix it.');
      await c.query(`update view_reports set status = 'rejected', decided_by = $2, decided_at = now(), reason = $3 where id = $1`, [reportId, admin.id, d.reason.trim()]);
      await enqueue(c, r.creator_id, 'views.rejected', { title, views: r.views, reason: d.reason.trim() });
      await writeAudit(c, { actorId: admin.id, action: 'views.rejected', entity: 'task', entityId: r.task_id, reason: d.reason.trim() });
      return;
    }
    const views = d.views === undefined ? Number(r.views) : Math.floor(Number(d.views));
    if (!Number.isFinite(views) || views < 0 || views > MAX_VIEWS) throw new DomainError('bad_views', 'Enter a view count.');
    const res = await applyReported(c, r.task_id, views);
    await c.query(`update view_reports set status = 'approved', approved_views = $3, decided_by = $2, decided_at = now(), reason = $4 where id = $1`,
      [reportId, admin.id, views, d.reason?.trim() || null]);
    await enqueue(c, r.creator_id, 'views.approved', { title, views, edited: views !== Number(r.views) ? 'yes' : '' });
    await writeAudit(c, { actorId: admin.id, action: 'views.approved', entity: 'task', entityId: r.task_id, before: { eligible: res.before }, after: { eligible: res.after, reported: views } });
  });
}

/** Admin sets the post views directly, for example after checking the post. Recorded as an approved report. */
export async function adminSetReportedViews(pool: Pool, admin: SessionUser, taskId: string, viewsIn: number, note?: string) {
  if (admin.role !== 'admin') throw forbidden('admins only');
  const views = Math.floor(Number(viewsIn));
  if (!Number.isFinite(views) || views < 0 || views > MAX_VIEWS) throw new DomainError('bad_views', 'Enter a view count.');
  return withTransaction(pool, async (c) => {
    const a = (await c.query(`select creator_id from task_assignments where task_id = $1 and status = 'active'`, [taskId])).rows[0];
    if (!a) throw conflict('no_creator', 'This task has no creator yet.');
    // A waiting report is settled by this number.
    await c.query(`update view_reports set status = 'approved', approved_views = $2, decided_by = $3, decided_at = now(), reason = 'Set by admin' where task_id = $1 and status = 'pending'`, [taskId, views, admin.id]);
    const res = await applyReported(c, taskId, views);
    await c.query(
      `insert into view_reports (task_id, creator_id, submitted_by, views, note, status, approved_views, decided_by, decided_at) values ($1,$2,$3,$4,$5,'approved',$4,$3,now())`,
      [taskId, a.creator_id, admin.id, views, note?.trim().slice(0, 500) || null]);
    await writeAudit(c, { actorId: admin.id, action: 'views.set', entity: 'task', entityId: taskId, before: { eligible: res.before }, after: { eligible: res.after, reported: views }, reason: note?.trim() || undefined });
  });
}

export interface PostLink { id: string; url: string; platform: string | null; addedAt: string }
export interface ViewReport { id: string; views: number; approvedViews: number | null; status: string; proofUrl: string | null; note: string | null; reason: string | null; byAdmin: boolean; at: string; decidedAt: string | null }

/** Post links, reports and the split between link views and reported views, for one task. */
export async function taskPostViews(c: Pool | PoolClient, taskId: string) {
  const t = (await c.query('select eligible_views, reported_views from tasks where id = $1', [taskId])).rows[0];
  const posts = (await c.query('select id, url, platform, created_at from task_posts where task_id = $1 order by created_at', [taskId])).rows
    .map((x): PostLink => ({ id: x.id, url: x.url, platform: x.platform, addedAt: x.created_at }));
  const reports = (await c.query(
    `select id, views, approved_views, status, proof_key, note, reason, submitted_by <> creator_id as by_admin, created_at, decided_at from view_reports where task_id = $1 order by created_at desc limit 20`, [taskId])).rows
    .map((x): ViewReport => ({ id: x.id, views: x.views, approvedViews: x.approved_views, status: x.status, proofUrl: mediaUrl(x.proof_key), note: x.note, reason: x.reason, byAdmin: x.by_admin, at: x.created_at, decidedAt: x.decided_at }));
  const reported = Number(t?.reported_views ?? 0);
  return { posts, reports, reportedViews: reported, linkViews: Math.max(0, Number(t?.eligible_views ?? 0) - reported) };
}

export async function creatorPostViews(pool: Pool, creator: SessionUser, taskId: string) {
  if (creator.role !== 'creator') throw forbidden('creators only');
  await creatorTask(pool, creator.id, taskId);
  return taskPostViews(pool, taskId);
}

export async function adminPostViews(pool: Pool, admin: SessionUser, taskId: string) {
  if (admin.role !== 'admin') throw forbidden('admins only');
  return taskPostViews(pool, taskId);
}

/** Every report waiting for admin, oldest first. */
export async function pendingViewReports(pool: Pool, admin: SessionUser) {
  if (admin.role !== 'admin') throw forbidden('admins only');
  const r = await pool.query(
    `select vr.id, vr.task_id, vr.views, vr.proof_key, vr.note, vr.created_at, t.reported_views, t.eligible_views, t.views_target, ca.title, u.display_name as creator, vr.creator_id
       from view_reports vr join tasks t on t.id = vr.task_id join campaigns ca on ca.id = t.campaign_id join users u on u.id = vr.creator_id
      where vr.status = 'pending' order by vr.created_at`);
  return r.rows.map((x) => ({ id: x.id as string, taskId: x.task_id as string, title: x.title as string, creator: x.creator as string, creatorId: x.creator_id as string,
    views: x.views as number, previous: x.reported_views as number, eligibleViews: x.eligible_views as number, viewsTarget: x.views_target as number,
    proofUrl: mediaUrl(x.proof_key), note: x.note as string | null, at: x.created_at as string }));
}
