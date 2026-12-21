import { randomBytes } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { InsufficientFunds, postTransaction, withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { DomainError, conflict, forbidden, notFound } from './errors.js';
import { activeSubscription, brandWalletId } from './billing.js';
import { getSetting } from './settings.js';
import { isSettlementWindow } from './window.js';
import type { SessionUser } from './auth.js';
import { enqueue } from './notify.js';
import { checkCampaignImage, mediaUrl } from './uploads.js';
import { preferredFor, setPreferredCreators } from './directory.js';

const requireRole = (u: SessionUser, role: 'brand' | 'admin' | 'creator') => { if (u.role !== role) throw forbidden(`${role}s only`); };

export async function budgetQuote(pool: Pool, viewsTarget: number) {
  const min = await getSetting(pool, 'min_paise_per_1000_views', 10000);
  const sug = await getSetting(pool, 'suggested_paise_per_1000_views', 15000);
  const minViews = await getSetting(pool, 'min_views_target', 500);
  return {
    minViews,
    minBudgetPaise: Math.ceil((viewsTarget * min) / 1000),
    suggestedBudgetPaise: Math.ceil((viewsTarget * sug) / 1000),
  };
}

/** What a brand is told about its offer: only whether it is acceptable. The floor itself stays private. */
export async function offerCheck(pool: Pool, viewsTarget: number, budgetPaise: number) {
  const q = await budgetQuote(pool, viewsTarget);
  const offerOk = viewsTarget > 0 && budgetPaise >= q.minBudgetPaise;
  // A word for how attractive the offer is, never the numbers behind it.
  const tier: 'low' | 'fair' | 'good' | 'great' = !offerOk ? 'low' : budgetPaise >= q.suggestedBudgetPaise * 1.5 ? 'great' : budgetPaise >= q.suggestedBudgetPaise ? 'good' : 'fair';
  return { minViews: q.minViews, viewsOk: viewsTarget >= q.minViews, offerOk, tier };
}

export interface CampaignInput { title: string; targetUrl: string; category?: string; description?: string; viewsTarget: number; budgetPaise: number; imageKey?: string | null; preferredCreatorIds?: string[] }

function checkUrl(u: string) {
  try {
    const p = new URL(u);
    if (p.protocol !== 'http:' && p.protocol !== 'https:') throw new Error();
  } catch { throw new DomainError('bad_url', 'target URL must be a valid http(s) link'); }
}

/**
 * A brand submits a campaign. In one transaction: the plan must be live, a campaign slot must be free
 * (used slots plus slots pending approval), and the budget moves from the wallet into a hold for this campaign.
 */
export async function submitCampaign(pool: Pool, brand: SessionUser, input: CampaignInput, now = new Date()): Promise<string> {
  requireRole(brand, 'brand');
  checkUrl(input.targetUrl);
  if (!input.title.trim()) throw new DomainError('bad_title', 'title is required');
  const q = await budgetQuote(pool, input.viewsTarget);
  if (!Number.isInteger(input.viewsTarget) || input.viewsTarget < q.minViews) throw new DomainError('views_too_low', `minimum is ${q.minViews} views`);
  if (!Number.isInteger(input.budgetPaise) || input.budgetPaise < q.minBudgetPaise) throw new DomainError('budget_too_low', 'This offer is too low for the number of views you want. Increase your budget or lower the views.');

  const image = await checkCampaignImage(pool, brand.id, input.imageKey);
  return withTransaction(pool, async (c) => {
    // Serialise submissions for this brand so the cap cannot be beaten by parallel requests.
    await c.query('select id from users where id = $1 for update', [brand.id]);
    const sub = await activeSubscription(c, brand.id, now);
    if (!sub) throw conflict('no_plan', 'you need an active plan to create campaigns');
    if (sub.campaign_limit !== null) {
      const pending = await c.query(`select count(*)::int as n from campaigns where subscription_id in (select id from subscriptions where brand_id = $1) and status = 'submitted'`, [brand.id]);
      if (sub.campaigns_used + pending.rows[0].n >= sub.campaign_limit) throw conflict('campaign_limit', 'your plan has no campaign slots left; upgrade to add more');
    }
    const ins = await c.query(
      `insert into campaigns (brand_id, subscription_id, title, target_url, category, description, views_target, budget_paise, image_key)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [brand.id, sub.id, input.title.trim(), input.targetUrl, input.category ?? null, input.description ?? null, input.viewsTarget, input.budgetPaise, image]);
    const id: string = ins.rows[0].id;
    if (input.preferredCreatorIds?.length) await setPreferredCreators(c, brand, id, input.preferredCreatorIds);
    const hold = await c.query(`insert into accounts (kind, campaign_id) values ('campaign_hold', $1) returning id`, [id]);
    try {
      await postTransaction(c, {
        kind: 'campaign_hold', idempotencyKey: `campaign-hold:${id}`,
        entries: [{ accountId: await brandWalletId(c, brand.id), amountPaise: -BigInt(input.budgetPaise) }, { accountId: hold.rows[0].id, amountPaise: BigInt(input.budgetPaise) }],
        reference: { campaignId: id }, createdBy: brand.id,
      });
    } catch (e) {
      if (e instanceof InsufficientFunds) throw new DomainError('insufficient_funds', 'not enough wallet balance; top up first', 402);
      throw e;
    }
    return id;
  });
}

async function holdAccount(c: PoolClient, campaignId: string): Promise<string> {
  return (await c.query(`select id from accounts where kind = 'campaign_hold' and campaign_id = $1`, [campaignId])).rows[0].id;
}

/** Give the whole held budget back to the brand's wallet. */
async function releaseHold(c: PoolClient, campaign: { id: string; brand_id: string }, actor: string, why: string) {
  const hold = await holdAccount(c, campaign.id);
  const bal = BigInt((await c.query('select balance_paise from accounts where id = $1', [hold])).rows[0].balance_paise);
  if (bal > 0n) {
    await postTransaction(c, {
      kind: 'hold_release', idempotencyKey: `campaign-release:${campaign.id}`,
      entries: [{ accountId: hold, amountPaise: -bal }, { accountId: await brandWalletId(c, campaign.brand_id), amountPaise: bal }],
      reference: { campaignId: campaign.id, why }, createdBy: actor,
    });
  }
}

export async function withdrawCampaign(pool: Pool, brand: SessionUser, campaignId: string): Promise<void> {
  requireRole(brand, 'brand');
  await withTransaction(pool, async (c) => {
    const r = await c.query('select * from campaigns where id = $1 and brand_id = $2 for update', [campaignId, brand.id]);
    const camp = r.rows[0];
    if (!camp) throw notFound('campaign');
    if (camp.status !== 'submitted') throw conflict('not_withdrawable', 'only campaigns waiting for approval can be withdrawn');
    await c.query(`update campaigns set status = 'cancelled' where id = $1`, [campaignId]);
    await releaseHold(c, camp, brand.id, 'withdrawn');
    await writeAudit(c, { actorId: brand.id, action: 'campaign.withdraw', entity: 'campaign', entityId: campaignId });
  });
}

export interface ApproveOptions { rewardPaise: number; deadlineAt: Date; minDeliveryPct?: number }

/** Admin decision. Approving creates the task with the reward the admin chose; rejecting needs a reason and frees the hold. */
export async function decideCampaign(
  pool: Pool, admin: SessionUser, campaignId: string, decision: 'approve' | 'reject', opts?: ApproveOptions, reason?: string, now = new Date(),
): Promise<void> {
  requireRole(admin, 'admin');
  if (decision === 'reject' && !reason?.trim()) throw new DomainError('reason_required', 'a reason is required to reject');
  await withTransaction(pool, async (c) => {
    const r = await c.query('select * from campaigns where id = $1 for update', [campaignId]);
    const camp = r.rows[0];
    if (!camp) throw notFound('campaign');
    if (camp.status !== 'submitted') throw conflict('not_pending', `campaign is already ${camp.status}`);
    if (decision === 'reject') {
      await c.query(`update campaigns set status = 'rejected', rejection_reason = $2, decided_by = $3, decided_at = now() where id = $1`, [campaignId, reason, admin.id]);
      await releaseHold(c, camp, admin.id, 'rejected');
      await enqueue(c, camp.brand_id, 'campaign.rejected', { title: camp.title, budgetPaise: String(camp.budget_paise), reason });
      await writeAudit(c, { actorId: admin.id, action: 'campaign.reject', entity: 'campaign', entityId: campaignId, reason });
      return;
    }
    if (!opts) throw new DomainError('reward_required', 'set a reward and a deadline to approve');
    if (!Number.isInteger(opts.rewardPaise) || opts.rewardPaise < 0) throw new DomainError('bad_reward', 'reward must be whole paise');
    if (opts.rewardPaise > Number(camp.budget_paise)) throw new DomainError('reward_above_budget', 'the reward cannot be more than the campaign budget');
    if (opts.deadlineAt.getTime() <= now.getTime()) throw new DomainError('bad_deadline', 'deadline must be in the future');
    const pct = opts.minDeliveryPct ?? await getSetting(c, 'default_min_delivery_pct', 30);
    await c.query(`update campaigns set status = 'approved', decided_by = $2, decided_at = now() where id = $1`, [campaignId, admin.id]);
    await c.query(`update subscriptions set campaigns_used = campaigns_used + 1 where id = $1`, [camp.subscription_id]);
    await c.query(
      `insert into tasks (campaign_id, views_target, reward_paise, min_delivery_pct, deadline_at) values ($1,$2,$3,$4,$5)`,
      [campaignId, camp.views_target, opts.rewardPaise, pct, opts.deadlineAt]);
    await enqueue(c, camp.brand_id, 'campaign.approved', { title: camp.title });
    await writeAudit(c, { actorId: admin.id, action: 'campaign.approve', entity: 'campaign', entityId: campaignId, after: { ...opts, minDeliveryPct: pct } });
  });
}

// ---------- reading ----------

export async function brandCampaigns(pool: Pool, brand: SessionUser) {
  requireRole(brand, 'brand');
  const r = await pool.query(
    `select c.id, c.title, c.target_url, c.category, c.description, c.views_target, c.budget_paise, c.status, c.rejection_reason, c.created_at, c.image_key,
            t.id as task_id, t.status as task_status, t.eligible_views, t.deadline_at,
            cl.delivery_pct, cl.charge_paise
       from campaigns c left join tasks t on t.campaign_id = c.id
       left join lateral (select delivery_pct, charge_paise from claims where task_id = t.id and status = 'approved' order by decided_at desc limit 1) cl on true
      where c.brand_id = $1 order by c.created_at desc`, [brand.id]);
  const pref = await preferredFor(pool, r.rows.map((x) => x.id));
  return r.rows.map((x) => ({
    preferred: pref.get(x.id) ?? [],
    id: x.id, title: x.title, targetUrl: x.target_url, category: x.category, description: x.description as string | null, viewsTarget: x.views_target, budgetPaise: Number(x.budget_paise),
    status: x.status, rejectionReason: x.rejection_reason, createdAt: x.created_at, imageUrl: mediaUrl(x.image_key),
    task: x.task_id && { id: x.task_id, status: x.task_status, eligibleViews: x.eligible_views, deadlineAt: x.deadline_at },
    result: x.charge_paise === null || x.charge_paise === undefined ? null : { deliveryPct: x.delivery_pct as number, chargePaise: Number(x.charge_paise), returnedPaise: Math.max(0, Number(x.budget_paise) - Number(x.charge_paise)) },
  }));
}

export async function adminCampaigns(pool: Pool, admin: SessionUser, status = 'submitted') {
  requireRole(admin, 'admin');
  const r = await pool.query(
    `select c.*, bp.business_name, bp.website, s.id as sub_id, p.name as plan_name, u.avatar_key as brand_avatar,
            (select coalesce(balance_paise, 0) from accounts k where k.owner_user_id = c.brand_id and k.kind = 'brand_wallet') as wallet,
            (select count(*) from campaigns o where o.brand_id = c.brand_id and o.status in ('completed','live','approved')) as past
       from campaigns c join users u on u.id = c.brand_id
       left join brand_profiles bp on bp.user_id = c.brand_id
       join subscriptions s on s.id = c.subscription_id join plans p on p.id = s.plan_id
      where c.status = $1 order by c.created_at`, [status]);
  const min = await getSetting(pool, 'min_paise_per_1000_views', 10000);
  const target = await getSetting(pool, 'suggested_paise_per_1000_views', 15000);
  const pref = await preferredFor(pool, r.rows.map((x) => x.id));
  return r.rows.map((x) => ({
    preferred: pref.get(x.id) ?? [],
    id: x.id, title: x.title, targetUrl: x.target_url, category: x.category, viewsTarget: x.views_target, budgetPaise: Number(x.budget_paise),
    businessName: x.business_name, brandId: x.brand_id, website: x.website, plan: x.plan_name, createdAt: x.created_at, walletPaise: Number(x.wallet ?? 0), pastCampaigns: Number(x.past),
    minBudgetPaise: Math.ceil((x.views_target * min) / 1000),
    targetBudgetPaise: Math.ceil((x.views_target * target) / 1000),
    imageUrl: mediaUrl(x.image_key), brandAvatarUrl: mediaUrl(x.brand_avatar),
  }));
}

// ---------- tasks and assignment ----------

const MAX_LABEL = 'max_active_tasks_per_creator';

export interface Suggestion { taskId: string; campaignTitle: string; creatorId: string; creatorName: string; score: number; breakdown: Record<string, number> }

/** Score each unassigned task against every approved creator with spare capacity, best match per task, no creator over capacity. */
export async function suggestAssignments(pool: Pool, admin: SessionUser): Promise<Suggestion[]> {
  requireRole(admin, 'admin');
  const cap = await getSetting(pool, MAX_LABEL, 3);
  const tasks = await pool.query(
    `select t.id, c.title, c.category, coalesce((select array_agg(p.creator_id::text) from campaign_preferred_creators p where p.campaign_id = c.id), '{}') as wanted
       from tasks t join campaigns c on c.id = t.campaign_id where t.status = 'posted' order by t.deadline_at`);
  const creators = await pool.query(
    `select u.id, u.display_name, cp.niches, cp.profile_strength, cp.reliability_score,
            (select count(*)::int from task_assignments a where a.creator_id = u.id and a.status = 'active') as active,
            (select count(*)::int from task_assignments a join tasks t on t.id = a.task_id where a.creator_id = u.id and a.status = 'completed' and t.status = 'approved') as done
       from users u join creator_profiles cp on cp.user_id = u.id where u.role = 'creator' and u.status = 'approved'`);
  const used = new Map<string, number>(creators.rows.map((x) => [x.id, x.active]));
  const out: Suggestion[] = [];
  for (const t of tasks.rows) {
    let best: Suggestion | null = null;
    for (const cr of creators.rows) {
      const active = used.get(cr.id)!;
      if (active >= cap) continue;
      const fit = t.category && (cr.niches as string[]).map((n) => n.toLowerCase()).includes(String(t.category).toLowerCase()) ? 30 : 0;
      const reliability = 25 * (cr.reliability_score / 100);
      const profile = 20 * (cr.profile_strength / 100);
      const capacity = 15 * (1 - active / cap);
      const past = 10 * Math.min(1, cr.done / 5);
      const asked = (t.wanted as string[]).includes(cr.id) ? 100 : 0; // the brand picked this creator: they come first when free
      const score = Math.round((fit + reliability + profile + capacity + past + asked) * 10) / 10;
      if (!best || score > best.score) {
        best = { taskId: t.id, campaignTitle: t.title, creatorId: cr.id, creatorName: cr.display_name, score,
          breakdown: { categoryFit: fit, reliability: Math.round(reliability * 10) / 10, profile: Math.round(profile * 10) / 10, capacity: Math.round(capacity * 10) / 10, pastPerformance: past, brandRequest: asked } };
      }
    }
    if (best) { out.push(best); used.set(best.creatorId, used.get(best.creatorId)! + 1); }
  }
  return out;
}

function newCode(): string { return randomBytes(6).toString('base64url'); }

/**
 * Give a task to one creator. The database allows only one active assignment per task, so two admins
 * (or two clicks) can never assign the same task twice. New assignments stop in the settlement window unless overridden with a reason.
 */
export async function assignTask(
  pool: Pool, admin: SessionUser, taskId: string, creatorId: string, opts: { override?: boolean; reason?: string } = {}, now = new Date(),
): Promise<{ assignmentId: string; code: string }> {
  requireRole(admin, 'admin');
  const start = await getSetting(pool, 'settlement_window_start_day', 24);
  const end = await getSetting(pool, 'settlement_window_end_day', 25);
  const inWindow = isSettlementWindow(now, start, end);
  if (inWindow && !(opts.override && opts.reason?.trim())) throw new DomainError('settlement_window', 'new tasks are not assigned on the 24th and 25th (override needs a reason)');
  const cap = await getSetting(pool, MAX_LABEL, 3);

  return withTransaction(pool, async (c) => {
    const t = (await c.query('select * from tasks where id = $1 for update', [taskId])).rows[0];
    if (!t) throw notFound('task');
    if (t.status !== 'posted') throw conflict('already_assigned', `task is ${t.status}`);
    if (t.deadline_at.getTime() <= now.getTime()) throw new DomainError('task_expired', 'task deadline has passed');
    const cr = (await c.query(`select id from users where id = $1 and role = 'creator' and status = 'approved' for update`, [creatorId])).rows[0];
    if (!cr) throw notFound('creator');
    const active = (await c.query(`select count(*)::int as n from task_assignments where creator_id = $1 and status = 'active'`, [creatorId])).rows[0].n;
    if (active >= cap) throw conflict('creator_at_capacity', `creator already has ${cap} active tasks`);
    let a;
    try {
      a = await c.query(`insert into task_assignments (task_id, creator_id) values ($1, $2) returning id`, [taskId, creatorId]);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw conflict('already_assigned', 'task already has an active creator');
      throw e;
    }
    const code = newCode();
    await c.query('insert into tracking_links (assignment_id, code) values ($1, $2)', [a.rows[0].id, code]);
    await c.query(`update tasks set status = 'assigned' where id = $1`, [taskId]);
    await c.query(`update campaigns set status = 'live' where id = $1`, [t.campaign_id]);
    const title = (await c.query('select title from campaigns where id = $1', [t.campaign_id])).rows[0].title;
    await enqueue(c, creatorId, 'task.assigned', { title, viewsTarget: t.views_target, rewardPaise: String(t.reward_paise), deadlineAt: t.deadline_at });
    await writeAudit(c, { actorId: admin.id, action: 'task.assign', entity: 'task', entityId: taskId, after: { creatorId }, reason: inWindow ? opts.reason : undefined });
    return { assignmentId: a.rows[0].id, code };
  });
}

export async function adminTasks(pool: Pool, admin: SessionUser, status = 'posted') {
  requireRole(admin, 'admin');
  const r = await pool.query(
    `select t.*, c.title, c.category, c.budget_paise, c.target_url, c.brand_id, bp.business_name, a.creator_id, cu.display_name as creator
       from tasks t join campaigns c on c.id = t.campaign_id left join brand_profiles bp on bp.user_id = c.brand_id
       left join task_assignments a on a.task_id = t.id and a.status = 'active' left join users cu on cu.id = a.creator_id
      where (($1::text = 'all' and t.status in ('posted','assigned','in_progress','target_reached','claim_requested')) or t.status::text = $1) order by t.deadline_at`, [status]);
  return r.rows.map((x) => ({
    id: x.id, campaignId: x.campaign_id, title: x.title, category: x.category, viewsTarget: x.views_target, rewardPaise: Number(x.reward_paise),
    budgetPaise: Number(x.budget_paise), marginPaise: Number(x.budget_paise) - Number(x.reward_paise), deadlineAt: x.deadline_at, status: x.status, eligibleViews: x.eligible_views,
    brand: x.business_name ?? null, brandId: x.brand_id, creator: x.creator ?? null, creatorId: x.creator_id ?? null, minDeliveryPct: x.min_delivery_pct as number,
  }));
}

/** The creator's own tasks with live progress and the link to share. */
export async function creatorTasks(pool: Pool, creator: SessionUser, baseUrl: string) {
  requireRole(creator, 'creator');
  const r = await pool.query(
    `select a.id as assignment_id, a.status as assignment_status, t.id, t.status, t.views_target, t.eligible_views, t.reward_paise, t.min_delivery_pct, t.deadline_at,
            c.title, c.category, c.description, c.target_url, c.image_key, bp.business_name, l.code,
            cl.status as claim_status, cl.reward_paise as claim_reward, cl.delivery_pct, cl.reason as claim_reason, cl.decided_at
       from task_assignments a join tasks t on t.id = a.task_id join campaigns c on c.id = t.campaign_id
       left join brand_profiles bp on bp.user_id = c.brand_id
       left join tracking_links l on l.assignment_id = a.id
       left join lateral (select * from claims where task_id = t.id and creator_id = a.creator_id order by requested_at desc limit 1) cl on true
      where a.creator_id = $1 order by a.created_at desc`, [creator.id]);
  return r.rows.map((x) => {
    let host: string | null = null; try { host = new URL(x.target_url).hostname.replace(/^www\./, ''); } catch { /* keep null */ }
    return {
      taskId: x.id as string, assignmentId: x.assignment_id as string, title: x.title as string, category: x.category as string | null, status: x.status as string,
      brand: (x.business_name as string | null) ?? null, imageUrl: mediaUrl(x.image_key), brief: (x.description as string | null) ?? null, destination: host,
      viewsTarget: x.views_target as number, eligibleViews: x.eligible_views as number, progressPct: Math.min(100, Math.floor((x.eligible_views * 100) / x.views_target)),
      rewardPaise: Number(x.reward_paise), minDeliveryPct: x.min_delivery_pct as number, deadlineAt: x.deadline_at as string,
      link: x.code ? `${baseUrl.replace(/\/$/, '')}/r/${x.code}` : null,
      claim: x.claim_status ? { status: x.claim_status as string, rewardPaise: x.claim_reward === null ? null : Number(x.claim_reward), deliveryPct: x.delivery_pct as number | null, reason: x.claim_reason as string | null, decidedAt: x.decided_at as string | null } : null,
    };
  });
}

/** Every campaign, grouped the way the admin thinks about them: needs review, running, finished, turned down. */
export async function adminCampaignList(pool: Pool, admin: SessionUser, filter: string) {
  requireRole(admin, 'admin');
  const sets: Record<string, string[]> = { review: ['submitted'], running: ['approved', 'live'], finished: ['completed'], rejected: ['rejected'], all: ['submitted', 'approved', 'live', 'completed', 'rejected'] };
  const st = sets[filter] ?? sets.running!;
  const r = await pool.query(
    `select c.id, c.title, c.status, c.views_target, c.budget_paise, c.created_at, c.category, c.brand_id, bp.business_name, c.image_key, bu.avatar_key as brand_avatar, ca.avatar_key as creator_avatar,
            t.id as task_id, t.status as task_status, t.eligible_views, t.reward_paise, t.deadline_at,
            a.creator_id, cu.display_name as creator
       from campaigns c left join brand_profiles bp on bp.user_id = c.brand_id
       left join tasks t on t.campaign_id = c.id
       left join task_assignments a on a.task_id = t.id and a.status = 'active' left join users cu on cu.id = a.creator_id
       left join users bu on bu.id = c.brand_id left join users ca on ca.id = a.creator_id
      where c.status::text = any($1) order by c.created_at desc limit 200`, [st]);
  return r.rows.map((x) => ({
    id: x.id as string, title: x.title as string, status: x.status as string, category: x.category as string | null, viewsTarget: x.views_target as number,
    budgetPaise: Number(x.budget_paise), createdAt: x.created_at as string, brand: (x.business_name as string | null) ?? null, brandId: x.brand_id as string,
    imageUrl: mediaUrl(x.image_key as string | null), brandAvatarUrl: mediaUrl(x.brand_avatar as string | null), creatorAvatarUrl: mediaUrl(x.creator_avatar as string | null),
    task: x.task_id ? { id: x.task_id as string, status: x.task_status as string, eligibleViews: x.eligible_views as number, rewardPaise: Number(x.reward_paise), deadlineAt: x.deadline_at as string, creator: (x.creator as string | null) ?? null, creatorId: (x.creator_id as string | null) ?? null } : null,
  }));
}
