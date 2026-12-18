import type { Pool } from 'pg';
import { withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { DomainError, forbidden, notFound } from './errors.js';
import { closeExpiredTasks } from './claims.js';
import { expireSubscriptions } from './billing.js';
import { pruneViewEvents } from './tracking.js';
import { istMonthRange } from './creators.js';
import { istParts } from './window.js';
import type { SessionUser } from './auth.js';
import { notifyExpiringSubscriptions } from './notify.js';

const isAdmin = (u: SessionUser) => { if (u.role !== 'admin') throw forbidden(); };

export async function adminOverview(pool: Pool, admin: SessionUser) {
  isAdmin(admin);
  const q = async (sql: string) => Number((await pool.query(sql)).rows[0].n);
  return {
    waiting: {
      registrations: await q(`select count(*) as n from users where status = 'pending' and role <> 'admin'`),
      campaigns: await q(`select count(*) as n from campaigns where status = 'submitted'`),
      claims: await q(`select count(*) as n from claims where status = 'pending'`),
      redemptions: await q(`select count(*) as n from redemption_requests where status = 'open'`),
      toPay: await q(`select count(*) as n from redemption_requests where status = 'approved'`),
      tickets: await q(`select count(*) as n from tickets where status = 'open'`),
      unassignedTasks: await q(`select count(*) as n from tasks where status = 'posted'`),
    },
    money: {
      brandCreditPaise: await q(`select coalesce(sum(balance_paise),0) as n from accounts where kind = 'brand_wallet'`),
      heldForCampaignsPaise: await q(`select coalesce(sum(balance_paise),0) as n from accounts where kind = 'campaign_hold'`),
      owedToCreatorsPaise: await q(`select coalesce(sum(balance_paise),0) as n from accounts where kind in ('creator_wallet','redemption_hold')`),
      platformRevenuePaise: await q(`select coalesce(sum(balance_paise),0) as n from accounts where kind = 'platform_revenue'`),
    },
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
  return r.rows.map((x) => ({ id: Number(x.id), action: x.action, entity: x.entity, entityId: x.entity_id, reason: x.reason, before: x.before, after: x.after, at: x.created_at, actor: x.actor }));
}

export async function listUsers(pool: Pool, admin: SessionUser, role?: 'creator' | 'brand', status?: string) {
  isAdmin(admin);
  const r = await pool.query(
    `select id, role, email, display_name, status, created_at from users where role <> 'admin' and ($1::text is null or role = $1::user_role) and ($2::text is null or status = $2::user_status) order by created_at desc limit 500`,
    [role ?? null, status ?? null]);
  return r.rows.map((x) => ({ id: x.id, role: x.role, email: x.email, name: x.display_name, status: x.status, createdAt: x.created_at }));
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
