import type { Pool } from 'pg';
import { withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { adminTasks } from './campaigns.js';
import { DomainError, forbidden, notFound } from './errors.js';
import { closeExpiredTasks } from './claims.js';
import { expireSubscriptions } from './billing.js';
import { pruneViewEvents } from './tracking.js';
import { istMonthRange } from './creators.js';
import { istParts } from './window.js';
import { mediaUrl } from './uploads.js';
import { verificationGaps } from './approvals.js';
import type { SessionUser } from './auth.js';
import { notifyExpiringSubscriptions } from './notify.js';
import { getPayoutDetails, maskPayout } from './payout.js';

const isAdmin = (u: SessionUser) => { if (u.role !== 'admin') throw forbidden(); };

export async function adminOverview(pool: Pool, admin: SessionUser) {
  isAdmin(admin);
  const q = async (sql: string) => Number((await pool.query(sql)).rows[0].n);
  return {
    waiting: {
      registrations: await q(`select count(*) as n from users where status = 'pending' and role <> 'admin' and verification_submitted_at is not null`),
      campaigns: await q(`select count(*) as n from campaigns where status = 'submitted'`),
      claims: await q(`select count(*) as n from claims where status = 'pending'`),
      redemptions: await q(`select count(*) as n from redemption_requests where status = 'open'`),
      toPay: await q(`select count(*) as n from redemption_requests where status = 'approved'`),
      tickets: await q(`select count(*) as n from tickets where status = 'open'`),
      unassignedTasks: await q(`select count(*) as n from tasks where status = 'posted'`),
    },
    money: {
      receivedPaise: await q(`select coalesce(sum(amount_paise),0) as n from payment_orders where status in ('paid','review')`),
      brandWalletsPaise: await q(`select coalesce(sum(balance_paise),0) as n from accounts where kind = 'brand_wallet'`),
      heldForCampaignsPaise: await q(`select coalesce(sum(balance_paise),0) as n from accounts where kind = 'campaign_hold'`),
      creatorBalancesPaise: await q(`select coalesce(sum(balance_paise),0) as n from accounts where kind in ('creator_wallet','redemption_hold')`),
      beingEarnedPaise: await q(`select coalesce(sum(reward_paise),0) as n from tasks where status in ('assigned','in_progress','target_reached','claim_requested')`),
      paidOutPaise: await q(`select coalesce(sum(amount_paise),0) as n from redemption_requests where status = 'paid'`),
      platformRevenuePaise: await q(`select coalesce(sum(balance_paise),0) as n from accounts where kind = 'platform_revenue'`),
    },
    live: (await adminTasks(pool, admin, 'all')).filter((t) => t.status !== 'posted').slice(0, 6),
    daily: (await pool.query(
      `select to_char(d, 'YYYY-MM-DD') as day, coalesce(v.clicks, 0)::int as clicks, coalesce(v.eligible, 0)::int as eligible
         from generate_series((now() at time zone 'Asia/Kolkata')::date - 13, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d
         left join (select (created_at at time zone 'Asia/Kolkata')::date as day, count(*) as clicks, count(*) filter (where eligible) as eligible
                      from view_events where created_at >= now() - interval '15 days' group by 1) v on v.day = d::date order by d`)).rows
      .map((x) => ({ day: x.day as string, clicks: x.clicks as number, eligible: x.eligible as number })),
    recent: await listAudit(pool, admin, { limit: 25 }),
    activity: {
      liveCampaigns: await q(`select count(*) as n from campaigns where status = 'live'`),
      creators: await q(`select count(*) as n from users where role = 'creator' and status = 'approved'`),
      brands: await q(`select count(*) as n from users where role = 'brand' and status = 'approved'`),
      eligibleViewsToday: await q(`select count(*) as n from view_events where eligible and created_at >= now() - interval '24 hours'`),
    },
  };
}

export type ReportPeriod = 'daily' | 'weekly' | 'monthly';

/** Totals for the last day, the last 7 days, or the current Indian-time month. */
export async function adminReport(pool: Pool, admin: SessionUser, period: ReportPeriod, now = new Date()) {
  isAdmin(admin);
  const to = now;
  const from = period === 'monthly' ? istMonthRange(now).start : new Date(now.getTime() - (period === 'daily' ? 1 : 7) * 86400_000);
  const one = async (sql: string) => (await pool.query(sql, [from, to])).rows[0];
  const views = await one(`select count(*)::int as clicks, count(*) filter (where not is_bot)::int as views, count(*) filter (where eligible)::int as eligible from view_events where created_at >= $1 and created_at < $2`);
  const claims = await one(`select count(*) filter (where status = 'approved')::int as approved, count(*) filter (where status = 'rejected')::int as rejected, coalesce(sum(reward_paise) filter (where status = 'approved'), 0) as rewards from claims where decided_at >= $1 and decided_at < $2`);
  const pay = await one(`select count(*)::int as n, coalesce(sum(amount_paise), 0) as total from redemption_requests where status = 'paid' and paid_at >= $1 and paid_at < $2`);
  const inflow = await one(`select coalesce(sum(p.amount_paise), 0) as total, count(*)::int as n from payment_orders p where status in ('paid','review') and paid_at >= $1 and paid_at < $2`);
  const camps = await one(`select count(*)::int as submitted from campaigns where created_at >= $1 and created_at < $2`);
  const users = await one(`select count(*) filter (where role = 'creator')::int as creators, count(*) filter (where role = 'brand')::int as brands from users where created_at >= $1 and created_at < $2`);
  return {
    period, from, to,
    traffic: views,
    campaignsSubmitted: camps.submitted,
    claims: { approved: claims.approved, rejected: claims.rejected, rewardsCreditedPaise: Number(claims.rewards) },
    payouts: { count: pay.n, totalPaise: Number(pay.total) },
    paymentsReceived: { count: inflow.n, totalPaise: Number(inflow.total) },
    newRegistrations: users,
  };
}

const EDITABLE_SETTINGS = new Set([
  'min_creator_redemption_paise', 'min_brand_refund_paise', 'default_min_delivery_pct', 'settlement_window_start_day', 'settlement_window_end_day',
  'min_topup_paise', 'min_views_target', 'min_paise_per_1000_views', 'suggested_paise_per_1000_views', 'max_active_tasks_per_creator', 'allowed_countries',
  'gst_rate_pct', 'platform_legal_name', 'platform_gstin', 'platform_state_code', 'platform_address', 'invoice_prefix',
]);
const TEXT_SETTINGS = new Set(['platform_legal_name', 'platform_gstin', 'platform_state_code', 'platform_address', 'invoice_prefix']);

export async function listSettings(pool: Pool, admin: SessionUser) {
  isAdmin(admin);
  const r = await pool.query('select key, value, updated_at from settings order by key');
  return r.rows.filter((x) => EDITABLE_SETTINGS.has(x.key)).map((x) => ({ key: x.key, value: x.value, updatedAt: x.updated_at }));
}

export async function updateSetting(pool: Pool, admin: SessionUser, key: string, value: unknown, reason: string) {
  isAdmin(admin);
  if (!EDITABLE_SETTINGS.has(key)) throw new DomainError('unknown_setting', 'that setting cannot be changed here');
  if (!reason.trim()) throw new DomainError('reason_required', 'say why you are changing it');
  if (key === 'allowed_countries') {
    if (!Array.isArray(value) || !value.every((v) => typeof v === 'string' && /^[A-Za-z]{2}$/.test(v))) throw new DomainError('bad_value', 'use a list of 2-letter country codes');
    value = value.map((v: string) => v.toUpperCase());
  } else if (TEXT_SETTINGS.has(key)) {
    if (typeof value !== 'string' || !value.trim() || value.length > 300) throw new DomainError('bad_value', 'enter some text (up to 300 characters)');
    value = value.trim();
    if (key === 'platform_gstin' && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test((value = (value as string).toUpperCase()) as string)) throw new DomainError('bad_value', 'that GSTIN does not look right');
    if (key === 'platform_state_code' && !/^\d{2}$/.test(value as string)) throw new DomainError('bad_value', 'use the 2-digit GST state code, like 29');
    if (key === 'invoice_prefix' && !/^[A-Z0-9]{1,8}$/.test(value as string)) throw new DomainError('bad_value', 'use 1 to 8 capital letters or digits');
  } else if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) throw new DomainError('bad_value', 'use a whole number');
  if (key === 'gst_rate_pct' && (value as number) > 28) throw new DomainError('bad_value', 'GST rate cannot be above 28%');
  if (key.endsWith('_pct') && (value as number) > 100) throw new DomainError('bad_value', 'a percent cannot be above 100');
  if (key.startsWith('settlement_window') && (value as number) > 28) throw new DomainError('bad_value', 'day must be 1 to 28');
  await withTransaction(pool, async (c) => {
    const old = (await c.query('select value from settings where key = $1', [key])).rows[0]?.value;
    await c.query(`insert into settings (key, value, updated_by, updated_at) values ($1, $2, $3, now()) on conflict (key) do update set value = $2, updated_by = $3, updated_at = now()`, [key, JSON.stringify(value), admin.id]);
    await writeAudit(c, { actorId: admin.id, action: 'setting.update', entity: 'setting', entityId: key, before: old, after: value, reason });
  });
}

export interface PlanInput { id?: string; name: string; pricePaise: number; validityMonths: number; campaignLimit: number | null; active?: boolean }

export async function upsertPlan(pool: Pool, admin: SessionUser, p: PlanInput): Promise<string> {
  isAdmin(admin);
  if (!p.name.trim() || !(p.pricePaise > 0) || !(p.validityMonths > 0) || (p.campaignLimit !== null && !(p.campaignLimit > 0))) throw new DomainError('bad_plan', 'check the plan name, price, validity and campaign limit');
  return withTransaction(pool, async (c) => {
    let id = p.id;
    if (id) {
      const r = await c.query(`update plans set name = $2, price_paise = $3, validity_months = $4, campaign_limit = $5, active = $6 where id = $1 returning id`,
        [id, p.name.trim(), p.pricePaise, p.validityMonths, p.campaignLimit, p.active ?? true]);
      if (!r.rowCount) throw notFound('plan');
    } else {
      id = (await c.query(`insert into plans (name, price_paise, validity_months, campaign_limit, active) values ($1,$2,$3,$4,$5) returning id`,
        [p.name.trim(), p.pricePaise, p.validityMonths, p.campaignLimit, p.active ?? true])).rows[0].id as string;
    }
    await writeAudit(c, { actorId: admin.id, action: p.id ? 'plan.update' : 'plan.create', entity: 'plan', entityId: id, after: p });
    return id!;
  });
}

/** After manually checking a creator's channels, admin records how strong the profile is (0-100). */
export async function setProfileStrength(pool: Pool, admin: SessionUser, creatorId: string, strength: number, note?: string) {
  isAdmin(admin);
  if (!Number.isInteger(strength) || strength < 0 || strength > 100) throw new DomainError('bad_value', 'strength is 0 to 100');
  await withTransaction(pool, async (c) => {
    const r = await c.query('update creator_profiles set profile_strength = $2 where user_id = $1', [creatorId, strength]);
    if (!r.rowCount) throw notFound('creator');
    await writeAudit(c, { actorId: admin.id, action: 'creator.profile_strength', entity: 'user', entityId: creatorId, after: { strength }, reason: note });
  });
}

export async function listAudit(pool: Pool, admin: SessionUser, opts: { entity?: string; limit?: number } = {}) {
  isAdmin(admin);
  const r = await pool.query(
    `select a.id, a.action, a.entity, a.entity_id, a.reason, a.before, a.after, a.created_at, u.display_name as actor
       from audit_log a left join users u on u.id = a.actor_id where ($1::text is null or a.entity = $1) order by a.id desc limit $2`,
    [opts.entity ?? null, Math.min(opts.limit ?? 100, 500)]);
  // Resolve each target to a name people recognise: a person, a campaign title, a setting key.
  const ids = (e: string[]) => [...new Set(r.rows.filter((x) => e.includes(x.entity) && x.entity_id && /^[0-9a-f-]{36}$/.test(x.entity_id)).map((x) => x.entity_id as string))];
  const names = new Map<string, { label: string; userId?: string; role?: string }>();
  const load = async (sql: string, list: string[], fn: (x: { id: string; display_name: string; title: string; uid: string; role: string }) => void) => { if (list.length) (await pool.query(sql, [list])).rows.forEach((row) => fn(row as never)); };
  await load(`select id, display_name, role from users where id = any($1::uuid[])`, ids(['user', 'creator', 'brand']), (x) => names.set(x.id, { label: x.display_name, userId: x.id, role: x.role }));
  await load(`select id, title from campaigns where id = any($1::uuid[])`, ids(['campaign']), (x) => names.set(x.id, { label: x.title }));
  await load(`select t.id, c.title from tasks t join campaigns c on c.id = t.campaign_id where t.id = any($1::uuid[])`, ids(['task']), (x) => names.set(x.id, { label: x.title }));
  await load(`select cl.id, c.title from claims cl join tasks t on t.id = cl.task_id join campaigns c on c.id = t.campaign_id where cl.id = any($1::uuid[])`, ids(['claim']), (x) => names.set(x.id, { label: x.title }));
  await load(`select rr.id, u.display_name, u.id as uid, u.role from redemption_requests rr join users u on u.id = rr.user_id where rr.id = any($1::uuid[])`, ids(['redemption']), (x) => names.set(x.id, { label: x.display_name, userId: x.uid, role: x.role }));
  return r.rows.map((x) => {
    const n = x.entity_id ? names.get(x.entity_id) : undefined;
    return { id: Number(x.id), action: x.action as string, entity: x.entity as string, entityId: x.entity_id as string | null, reason: x.reason as string | null, before: x.before, after: x.after, at: x.created_at as string, actor: (x.actor as string | null) ?? null,
      target: n?.label ?? (x.entity === 'setting' || x.entity === 'plan' ? ((x.entity_id as string | null) ?? null) : null), targetUserId: n?.userId ?? null, targetRole: n?.role ?? null };
  });
}

export async function listUsers(pool: Pool, admin: SessionUser, role?: 'creator' | 'brand', status?: string) {
  isAdmin(admin);
  const r = await pool.query(
    `select u.id, u.role, u.email, u.display_name, u.status, u.created_at, u.avatar_key, u.verification_submitted_at, u.email_verified_at,
            (select max(created_at) from sessions s where s.user_id = u.id) as last_login,
            cp.city, cp.reliability_score, cp.profile_strength, cp.niches, cp.languages, cp.avg_views, cp.listed,
            (select coalesce(sum((ch->>'followers')::bigint), 0) from jsonb_array_elements(coalesce(cp.channels, '[]'::jsonb)) ch where (ch->>'followers') ~ '^[0-9]+$') as followers,
            bp.business_name, bp.business_type,
            (select coalesce(sum(cl.reward_paise), 0) from claims cl where cl.creator_id = u.id and cl.status = 'approved') as earned,
            (select count(*) from task_assignments a where a.creator_id = u.id and a.status = 'active') as active_tasks,
            (select count(*) from task_assignments a where a.creator_id = u.id) as all_tasks,
            (select coalesce(sum(t.eligible_views), 0) from task_assignments a join tasks t on t.id = a.task_id where a.creator_id = u.id) as delivered,
            (select balance_paise from accounts k where k.owner_user_id = u.id and k.kind = 'brand_wallet') as wallet,
            (select coalesce(sum(k.balance_paise), 0) from accounts k join campaigns c on c.id = k.campaign_id where k.kind = 'campaign_hold' and c.brand_id = u.id) as held,
            (select coalesce(sum(cl.charge_paise), 0) from claims cl join tasks t on t.id = cl.task_id join campaigns c on c.id = t.campaign_id where c.brand_id = u.id and cl.status = 'approved') as spent,
            (select count(*) from campaigns c where c.brand_id = u.id) as campaigns,
            (select count(*) from campaigns c where c.brand_id = u.id and c.status in ('approved', 'live')) as running,
            (select p.name from subscriptions s join plans p on p.id = s.plan_id where s.brand_id = u.id and s.status = 'active') as plan
       from users u left join creator_profiles cp on cp.user_id = u.id left join brand_profiles bp on bp.user_id = u.id
      where u.role <> 'admin' and ($1::text is null or u.role = $1::user_role) and ($2::text is null or u.status = $2::user_status) order by u.created_at desc`,
    [role ?? null, status ?? null]);
  return r.rows.map((x) => ({
    id: x.id as string, role: x.role as 'creator' | 'brand', email: x.email as string, name: (x.role === 'brand' && x.business_name ? x.business_name : x.display_name) as string, contact: x.display_name as string,
    status: x.status as string, createdAt: x.created_at as string, lastLogin: (x.last_login as string | null) ?? null, submittedAt: (x.verification_submitted_at as string | null) ?? null,
    avatarUrl: mediaUrl(x.avatar_key as string | null), emailVerified: x.email_verified_at !== null,
    city: (x.city as string | null) ?? null, reliability: (x.reliability_score as number | null) ?? null, strength: (x.profile_strength as number | null) ?? null,
    niches: (x.niches as string[] | null) ?? [], languages: (x.languages as string[] | null) ?? [], avgViews: (x.avg_views as number | null) ?? null, followers: Number(x.followers ?? 0), listed: x.listed !== false,
    businessType: (x.business_type as string | null) ?? null,
    earnedPaise: Number(x.earned), activeTasks: Number(x.active_tasks), allTasks: Number(x.all_tasks), deliveredViews: Number(x.delivered), walletPaise: x.wallet === null ? null : Number(x.wallet), heldPaise: Number(x.held), spentPaise: Number(x.spent),
    campaigns: Number(x.campaigns), running: Number(x.running), plan: (x.plan as string | null) ?? null,
  }));
}

/** Everything the admin needs to know about one creator or brand, in one call. */
export async function adminUserDetail(pool: Pool, admin: SessionUser, id: string) {
  isAdmin(admin);
  if (!/^[0-9a-f-]{36}$/.test(id)) throw notFound('user');
  const u = (await pool.query(
    `select u.*, (select max(created_at) from sessions s where s.user_id = u.id) as last_login from users u where u.id = $1 and u.role <> 'admin'`, [id])).rows[0];
  if (!u) throw notFound('user');
  const bal = async (kind: string) => Number((await pool.query(`select coalesce(sum(balance_paise), 0) as n from accounts where kind = $1 and owner_user_id = $2`, [kind, id])).rows[0].n);
  const tickets = (await pool.query(`select id, subject, status, updated_at from tickets where user_id = $1 order by updated_at desc limit 8`, [id])).rows
    .map((x) => ({ id: x.id as string, subject: x.subject as string, status: x.status as string, updatedAt: x.updated_at as string }));
  const requests = (await pool.query(`select id, amount_paise, status, created_at, paid_at, payout_reference from redemption_requests where user_id = $1 order by created_at desc limit 10`, [id])).rows
    .map((x) => ({ id: x.id as string, amountPaise: Number(x.amount_paise), status: x.status as string, at: x.created_at as string, paidAt: x.paid_at as string | null, reference: x.payout_reference as string | null }));
  const history = (await pool.query(
    `select a.id, a.action, a.reason, a.created_at, au.display_name as actor from audit_log a left join users au on au.id = a.actor_id
      where a.entity in ('user','creator','brand') and a.entity_id = $1 order by a.id desc limit 30`, [id])).rows
    .map((x) => ({ id: Number(x.id), action: x.action as string, reason: x.reason as string | null, at: x.created_at as string, actor: x.actor as string | null }));
  const payout = await getPayoutDetails(pool, { id, role: u.role }).catch(() => null);
  const user = { id: u.id as string, role: u.role as 'creator' | 'brand', status: u.status as string, email: u.email as string, phone: (u.phone as string | null) ?? null, name: u.display_name as string,
    createdAt: u.created_at as string, lastLogin: (u.last_login as string | null) ?? null, termsAcceptedAt: (u.terms_accepted_at as string | null) ?? null,
    avatarUrl: mediaUrl(u.avatar_key as string | null), submittedAt: (u.verification_submitted_at as string | null) ?? null,
    gaps: u.status === 'approved' ? [] : await verificationGaps(pool, { id: u.id, role: u.role } as SessionUser) };
  if (u.role === 'creator') {
    const p = (await pool.query(`select * from creator_profiles where user_id = $1`, [id])).rows[0] ?? {};
    const work = (await pool.query(
      `select t.id, ca.title, t.status, t.views_target, t.eligible_views, t.reward_paise, t.deadline_at, bp.business_name
         from task_assignments a join tasks t on t.id = a.task_id join campaigns ca on ca.id = t.campaign_id left join brand_profiles bp on bp.user_id = ca.brand_id
        where a.creator_id = $1 order by a.created_at desc limit 25`, [id])).rows
      .map((x) => ({ id: x.id as string, title: x.title as string, brand: (x.business_name as string | null) ?? null, status: x.status as string, viewsTarget: Number(x.views_target), eligibleViews: Number(x.eligible_views), rewardPaise: Number(x.reward_paise), deadlineAt: x.deadline_at as string }));
    const cs = (await pool.query(`select status, count(*)::int as n, coalesce(sum(reward_paise), 0) as rewards from claims where creator_id = $1 group by status`, [id])).rows;
    const count = (st: string) => (cs.find((x) => x.status === st)?.n as number | undefined) ?? 0;
    return { user, kind: 'creator' as const,
      profile: { city: (p.city as string) ?? null, languages: (p.languages as string[]) ?? [], niches: (p.niches as string[]) ?? [], channels: (p.channels as { platform?: string; url: string; followers?: number }[]) ?? [],
        avgViews: (p.avg_views as number) ?? null, notes: (p.audience_notes as string) ?? null, strength: (p.profile_strength as number) ?? 0, reliability: (p.reliability_score as number) ?? 70, hasPan: !!p.pan_encrypted },
      payout: payout ? maskPayout(payout) : null,
      money: { walletPaise: await bal('creator_wallet'), inPayoutPaise: await bal('redemption_hold'), earnedPaise: Number(cs.find((x) => x.status === 'approved')?.rewards ?? 0),
        paidPaise: requests.filter((r) => r.status === 'paid').reduce((a, r) => a + r.amountPaise, 0) },
      claims: { approved: count('approved'), rejected: count('rejected'), pending: count('pending') }, deliveredViews: work.reduce((a, w) => a + w.eligibleViews, 0), work, requests, tickets, history };
  }
  const bp = (await pool.query(`select * from brand_profiles where user_id = $1`, [id])).rows[0] ?? {};
  const sub = (await pool.query(`select p.name, s.expires_at, s.campaigns_used, p.campaign_limit from subscriptions s join plans p on p.id = s.plan_id where s.brand_id = $1 and s.status = 'active'`, [id])).rows[0];
  const work = (await pool.query(
    `select ca.id, ca.title, ca.status, ca.budget_paise, ca.views_target, ca.created_at, t.status as task_status, t.eligible_views, cu.display_name as creator
       from campaigns ca left join tasks t on t.campaign_id = ca.id
       left join task_assignments a on a.task_id = t.id and a.status = 'active' left join users cu on cu.id = a.creator_id
      where ca.brand_id = $1 order by ca.created_at desc limit 25`, [id])).rows
    .map((x) => ({ id: x.id as string, title: x.title as string, status: x.status as string, budgetPaise: Number(x.budget_paise), viewsTarget: Number(x.views_target), eligibleViews: Number(x.eligible_views ?? 0), taskStatus: (x.task_status as string | null) ?? null, creator: (x.creator as string | null) ?? null, createdAt: x.created_at as string }));
  const held = Number((await pool.query(`select coalesce(sum(k.balance_paise), 0) as n from accounts k join campaigns c on c.id = k.campaign_id where k.kind = 'campaign_hold' and c.brand_id = $1`, [id])).rows[0].n);
  const spent = Number((await pool.query(`select coalesce(sum(cl.charge_paise), 0) as n from claims cl join tasks t on t.id = cl.task_id join campaigns c on c.id = t.campaign_id where c.brand_id = $1 and cl.status = 'approved'`, [id])).rows[0].n);
  return { user, kind: 'brand' as const,
    profile: { businessName: (bp.business_name as string) ?? (u.display_name as string), businessType: (bp.business_type as string) ?? null, contact: (bp.contact_name as string) ?? (u.display_name as string), website: (bp.website as string) ?? null,
      gstin: (bp.gstin as string) ?? null, address: (bp.address as string) ?? null },
    payout: payout ? maskPayout(payout) : null,
    plan: sub ? { name: sub.name as string, expiresAt: sub.expires_at as string, used: Number(sub.campaigns_used), limit: sub.campaign_limit === null ? null : Number(sub.campaign_limit) } : null,
    money: { walletPaise: await bal('brand_wallet'), heldPaise: held, spentPaise: spent },
    deliveredViews: work.reduce((a, w) => a + w.eligibleViews, 0), work, requests, tickets, history };
}

/** Suspend or restore an account. Sessions are revoked on suspension. */
export async function setUserSuspended(pool: Pool, admin: SessionUser, userId: string, suspended: boolean, reason: string) {
  isAdmin(admin);
  if (!reason.trim()) throw new DomainError('reason_required', 'a reason is required');
  await withTransaction(pool, async (c) => {
    const u = (await c.query('select role, status from users where id = $1 for update', [userId])).rows[0];
    if (!u || u.role === 'admin') throw notFound('user');
    const next = suspended ? 'suspended' : 'approved';
    if (!suspended && u.status !== 'suspended') throw new DomainError('not_suspended', 'user is not suspended', 409);
    await c.query('update users set status = $2 where id = $1', [userId, next]);
    if (suspended) await c.query('update sessions set revoked_at = now() where user_id = $1 and revoked_at is null', [userId]);
    await writeAudit(c, { actorId: admin.id, action: suspended ? 'user.suspend' : 'user.restore', entity: 'user', entityId: userId, reason });
  });
}

/** Scheduled housekeeping: close tasks past their deadline, expire plans, prune old raw clicks. Safe to run any time, any number of times. */
export async function runDailyJobs(pool: Pool, now = new Date()) {
  const lock = await pool.connect();
  try {
    const got = (await lock.query('select pg_try_advisory_lock(727001) as ok')).rows[0].ok as boolean;
    if (!got) return { skipped: true as const };
    try {
      const tasks = await closeExpiredTasks(pool, now);
      const expired = await expireSubscriptions(pool, now);
      const pruned = await pruneViewEvents(pool, 90, now);
      const reminders = await notifyExpiringSubscriptions(pool, now);
      return { skipped: false as const, ...tasks, subscriptionsExpired: expired, eventsPruned: pruned, expiryReminders: reminders, ranOn: istParts(now) };
    } finally {
      await lock.query('select pg_advisory_unlock(727001)');
    }
  } finally {
    lock.release();
  }
}
