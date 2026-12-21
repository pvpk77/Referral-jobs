import type { Pool, PoolClient } from 'pg';
import { withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { DomainError, forbidden } from './errors.js';
import { financialYear } from './invoices.js';
import { getSetting } from './settings.js';
import { mediaUrl } from './uploads.js';
import type { SessionUser } from './auth.js';

const isAdmin = (u: SessionUser) => { if (u.role !== 'admin') throw forbidden(); };

export const EDITABLE_SETTINGS = new Set([
  'min_creator_redemption_paise', 'min_brand_refund_paise', 'default_min_delivery_pct', 'settlement_window_start_day', 'settlement_window_end_day',
  'min_topup_paise', 'min_views_target', 'min_paise_per_1000_views', 'suggested_paise_per_1000_views', 'max_active_tasks_per_creator', 'allowed_countries',
  'gst_rate_pct', 'platform_legal_name', 'platform_gstin', 'platform_state_code', 'platform_address', 'invoice_prefix',
]);
const TEXT_SETTINGS = new Set(['platform_legal_name', 'platform_gstin', 'platform_state_code', 'platform_address', 'invoice_prefix']);
const AT_LEAST_ONE = new Set(['min_creator_redemption_paise', 'min_brand_refund_paise', 'min_topup_paise', 'min_views_target', 'min_paise_per_1000_views',
  'suggested_paise_per_1000_views', 'max_active_tasks_per_creator', 'settlement_window_start_day', 'settlement_window_end_day']);
const LABEL: Record<string, string> = {
  min_paise_per_1000_views: 'The hidden floor', suggested_paise_per_1000_views: 'The target price', settlement_window_start_day: 'The opening day',
  settlement_window_end_day: 'The closing day', min_topup_paise: 'The smallest top-up',
};

/** Checks one value and returns it in the form it is stored in. Throws a message an admin can act on. */
export function checkSetting(key: string, value: unknown): unknown {
  if (!EDITABLE_SETTINGS.has(key)) throw new DomainError('unknown_setting', 'that setting cannot be changed here');
  if (key === 'allowed_countries') {
    if (!Array.isArray(value) || value.length === 0 || !value.every((v) => typeof v === 'string' && /^[A-Za-z]{2}$/.test(v))) throw new DomainError('bad_value', 'add at least one 2-letter country code');
    return [...new Set(value.map((v: string) => v.toUpperCase()))];
  }
  if (TEXT_SETTINGS.has(key)) {
    if (typeof value !== 'string' || !value.trim() || value.length > 300) throw new DomainError('bad_value', 'enter some text (up to 300 characters)');
    let v = value.trim();
    if (key === 'platform_gstin') { v = v.toUpperCase(); if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(v)) throw new DomainError('bad_value', 'that GSTIN does not look right'); }
    if (key === 'platform_state_code' && !/^\d{2}$/.test(v)) throw new DomainError('bad_value', 'use the 2-digit GST state code, like 29');
    if (key === 'invoice_prefix') { v = v.toUpperCase(); if (!/^[A-Z0-9]{1,8}$/.test(v)) throw new DomainError('bad_value', 'use 1 to 8 capital letters or digits'); }
    return v;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) throw new DomainError('bad_value', 'use a whole number');
  if (AT_LEAST_ONE.has(key) && value < 1) throw new DomainError('bad_value', 'use a number above zero');
  if (key === 'gst_rate_pct' && value > 28) throw new DomainError('bad_value', 'GST rate cannot be above 28%');
  if (key.endsWith('_pct') && value > 100) throw new DomainError('bad_value', 'a percent cannot be above 100');
  if (key.startsWith('settlement_window') && value > 28) throw new DomainError('bad_value', 'day must be 1 to 28');
  return value;
}

/** Saves several settings at once with one reason. Rules that tie settings together are checked on the result. */
export async function updateSettings(pool: Pool, admin: SessionUser, changes: Record<string, unknown>, reason: string) {
  isAdmin(admin);
  if (!reason.trim()) throw new DomainError('reason_required', 'say why you are changing it');
  const keys = Object.keys(changes);
  if (keys.length === 0) throw new DomainError('bad_value', 'nothing to save');
  const clean = Object.fromEntries(keys.map((k) => [k, checkSetting(k, changes[k])]));
  await withTransaction(pool, async (c) => {
    const cur = Object.fromEntries((await c.query('select key, value from settings')).rows.map((r) => [r.key as string, r.value as unknown]));
    const next = { ...cur, ...clean };
    const n = (k: string, d: number) => Number(next[k] ?? d);
    if (n('suggested_paise_per_1000_views', 15000) < n('min_paise_per_1000_views', 10000)) throw new DomainError('bad_value', `${LABEL.suggested_paise_per_1000_views} cannot be below the hidden floor`);
    if (n('settlement_window_end_day', 25) < n('settlement_window_start_day', 24)) throw new DomainError('bad_value', `${LABEL.settlement_window_end_day} cannot come before the opening day`);
    const minTopup = n('min_topup_paise', 25000);
    const low = (await c.query('select amount_paise from topup_packs where active and amount_paise < $1 order by amount_paise limit 1', [minTopup])).rows[0];
    if (low) throw new DomainError('bad_value', `the quick top-up of ₹${Number(low.amount_paise) / 100} would be below the new smallest top-up; change the quick amounts first`);
    for (const k of keys) {
      const before = cur[k];
      if (JSON.stringify(before) === JSON.stringify(clean[k])) continue;
      await c.query(`insert into settings (key, value, updated_by, updated_at) values ($1, $2, $3, now()) on conflict (key) do update set value = $2, updated_by = $3, updated_at = now()`, [k, JSON.stringify(clean[k]), admin.id]);
      await writeAudit(c, { actorId: admin.id, action: 'setting.update', entity: 'setting', entityId: k, before, after: clean[k], reason: reason.trim() });
    }
  });
}

/** Everything the settings screen shows: values with who changed them, plus the numbers that give them meaning. */
export async function adminSettingsView(pool: Pool, admin: SessionUser, system: { payments: 'live' | 'test' | 'off'; email: 'on' | 'screen' | 'off'; testTools: boolean }) {
  isAdmin(admin);
  const rows = (await pool.query(`select s.key, s.value, s.updated_at, u.display_name as by from settings s left join users u on u.id = s.updated_by order by s.key`)).rows;
  const settings = rows.filter((x) => EDITABLE_SETTINGS.has(x.key)).map((x) => ({ key: x.key as string, value: x.value as unknown, updatedAt: x.updated_at as string, updatedBy: (x.by as string | null) ?? null }));
  const offers = (await pool.query(
    `select c.title, c.status, round(c.budget_paise * 1000.0 / nullif(c.views_target, 0))::bigint as rate
       from campaigns c where c.created_at > now() - interval '90 days' and c.views_target > 0 order by c.created_at desc limit 80`)).rows
    .map((r) => ({ title: r.title as string, status: r.status as string, ratePaise: Number(r.rate) }));
  const topups = (await pool.query('select amount_paise from topup_packs where active order by amount_paise')).rows.map((r) => Number(r.amount_paise));
  const fy = financialYear(new Date());
  const last = (await pool.query('select last from invoice_counters where fy = $1', [fy])).rows[0]?.last as number | undefined;
  const issued = (await pool.query(`select count(*)::int as n from invoices where issued_at > now() - interval '400 days'`)).rows[0].n as number;
  const jobs = await getSetting<{ at: string } | null>(pool, 'jobs_last_run', null);
  return { settings, offers, topups, invoice: { fy, nextSeq: (last ?? 0) + 1, issued }, system: { ...system, lastChecksAt: jobs?.at ?? null } };
}

export async function adminPlans(pool: Pool, admin: SessionUser) {
  isAdmin(admin);
  const r = await pool.query(
    `select p.id, p.name, p.price_paise, p.validity_months, p.campaign_limit, p.active,
            count(s.id) filter (where s.status = 'active' and s.expires_at > now())::int as active_brands, count(s.id)::int as all_time
       from plans p left join subscriptions s on s.plan_id = p.id group by p.id order by p.price_paise`);
  return r.rows.map((x) => ({ id: x.id as string, name: x.name as string, pricePaise: Number(x.price_paise), validityMonths: x.validity_months as number,
    campaignLimit: x.campaign_limit as number | null, active: x.active as boolean, activeBrands: x.active_brands as number, allTime: x.all_time as number }));
}

/** The quick amounts brands pick from when they add money to the wallet. */
export async function setTopupPacks(pool: Pool, admin: SessionUser, amountsPaise: number[], reason: string) {
  isAdmin(admin);
  const list = [...new Set(amountsPaise)].sort((a, b) => a - b);
  if (list.length < 1 || list.length > 6) throw new DomainError('bad_value', 'keep 1 to 6 quick amounts');
  if (!list.every((v) => Number.isInteger(v) && v > 0 && v % 100 === 0)) throw new DomainError('bad_value', 'use whole rupee amounts');
  if (!reason.trim()) throw new DomainError('reason_required', 'say why you are changing it');
  await withTransaction(pool, async (c) => {
    const min = await getSetting<number>(c, 'min_topup_paise', 25000);
    if (list[0]! < min) throw new DomainError('bad_value', `quick amounts cannot be below the smallest top-up (₹${min / 100})`);
    const before = (await c.query('select amount_paise from topup_packs where active order by amount_paise')).rows.map((r) => Number(r.amount_paise));
    await c.query('update topup_packs set active = false');
    for (const v of list) {
      const u = await c.query('update topup_packs set active = true where id = (select id from topup_packs where amount_paise = $1 limit 1)', [v]);
      if (!u.rowCount) await c.query('insert into topup_packs (amount_paise) values ($1)', [v]);
    }
    await writeAudit(c, { actorId: admin.id, action: 'topup.update', entity: 'setting', entityId: 'topup_amounts', before, after: list, reason: reason.trim() });
  });
}

export async function recordChecksRun(pool: Pool | PoolClient, at = new Date()) {
  await pool.query(`insert into settings (key, value, updated_at) values ('jobs_last_run', $1, now()) on conflict (key) do update set value = $1, updated_at = now()`, [JSON.stringify({ at: at.toISOString() })]);
}

/* ---------------- Audit log ---------------- */

export const AUDIT_AREAS = {
  people: `(a.action like 'user.%' or a.action in ('creator.profile_strength', 'profile.update', 'payout_details.update'))`,
  campaigns: `a.action like 'campaign.%'`,
  work: `(a.action like 'task.%' or a.action like 'claim.%')`,
  payouts: `(a.action like 'redemption.%' or a.action = 'payout.export')`,
  money: `a.action like 'payment.%'`,
  settings: `(a.action like 'setting.%' or a.action like 'plan.%' or a.action like 'topup.%')`,
  security: `(a.action like 'auth.%' or a.action = 'pan.view')`,
} as const;
export type AuditArea = keyof typeof AUDIT_AREAS;
export type AuditWho = 'admin' | 'creator' | 'brand' | 'system';
export interface AuditQuery { area?: AuditArea; who?: AuditWho; from?: string; to?: string; q?: string; before?: number; limit?: number }

const FROM = `from audit_log a
  left join users u on u.id = a.actor_id
  left join users tu on a.entity = 'user' and tu.id::text = a.entity_id
  left join campaigns tc on a.entity = 'campaign' and tc.id::text = a.entity_id
  left join tasks tt on a.entity = 'task' and tt.id::text = a.entity_id
  left join claims tl on a.entity = 'claim' and tl.id::text = a.entity_id
  left join tasks tlt on tlt.id = tl.task_id
  left join campaigns ttc on ttc.id = coalesce(tt.campaign_id, tlt.campaign_id)
  left join redemption_requests rr on a.entity = 'redemption' and rr.id::text = a.entity_id
  left join users ru on ru.id = rr.user_id
  left join plans pl on a.entity = 'plan' and pl.id::text = a.entity_id`;
const SELECT = `select a.id, a.action, a.entity, a.entity_id, a.reason, a.before, a.after, a.created_at,
  u.id as actor_id, u.display_name as actor, u.role as actor_role, u.avatar_key as actor_avatar,
  coalesce(tu.display_name, tc.title, ttc.title, ru.display_name, pl.name, case when a.entity = 'setting' then a.entity_id end) as target,
  coalesce(tu.id, ru.id) as target_user_id, coalesce(tu.role, ru.role) as target_role, coalesce(tu.avatar_key, ru.avatar_key) as target_avatar`;

function where(f: AuditQuery, skip: { area?: boolean; dates?: boolean; q?: boolean; before?: boolean } = {}) {
  const w: string[] = []; const args: unknown[] = [];
  const add = (sql: string, v?: unknown) => { if (v !== undefined) { args.push(v); w.push(sql.replace('$?', `$${args.length}`)); } else w.push(sql); };
  if (!skip.area && f.area && AUDIT_AREAS[f.area]) add(AUDIT_AREAS[f.area]);
  if (f.who === 'system') add('a.actor_id is null');
  else if (f.who) add('u.role::text = $?', f.who);
  if (!skip.dates && f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) add(`a.created_at >= ($?::date)::timestamp at time zone 'Asia/Kolkata'`, f.from);
  if (!skip.dates && f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) add(`a.created_at < ($?::date + 1)::timestamp at time zone 'Asia/Kolkata'`, f.to);
  if (!skip.q && f.q?.trim()) add(`concat_ws(' ', u.display_name, a.reason, a.action, a.entity_id, tu.display_name, tc.title, ttc.title, ru.display_name, pl.name) ilike $?`, `%${f.q.trim().replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
  if (!skip.before && f.before) add('a.id < $?', f.before);
  return { sql: w.length ? `where ${w.join(' and ')}` : '', args };
}

const auditRow = (x: Record<string, any>) => ({
  id: Number(x.id), action: x.action as string, entity: x.entity as string, entityId: x.entity_id as string | null, reason: x.reason as string | null,
  before: x.before as unknown, after: x.after as unknown, at: x.created_at as string,
  actor: (x.actor as string | null) ?? null, actorId: (x.actor_id as string | null) ?? null, actorRole: (x.actor_role as string | null) ?? null, actorAvatarUrl: mediaUrl(x.actor_avatar ?? null),
  target: (x.target as string | null) ?? null, targetUserId: (x.target_user_id as string | null) ?? null, targetRole: (x.target_role as 'creator' | 'brand' | null) ?? null, targetAvatarUrl: mediaUrl(x.target_avatar ?? null),
});

/** One page of the audit log, newest first, with counts for the filter chips and the last 14 days of activity. */
export async function auditFeed(pool: Pool, admin: SessionUser, f: AuditQuery) {
  isAdmin(admin);
  const limit = Math.min(Math.max(f.limit ?? 60, 1), 200);
  const w = where(f);
  const rows = (await pool.query(`${SELECT} ${FROM} ${w.sql} order by a.id desc limit ${limit + 1}`, w.args)).rows;
  const more = rows.length > limit;
  const items = rows.slice(0, limit).map(auditRow);
  // Chip counts ignore the area itself and paging, so each chip says what it would show.
  const cw = where(f, { area: true, before: true });
  const areaSql = Object.entries(AUDIT_AREAS).map(([k, s]) => `count(*) filter (where ${s})::int as "${k}"`).join(', ');
  const counts = (await pool.query(`select count(*)::int as "all", ${areaSql} ${FROM} ${cw.sql}`, cw.args)).rows[0] as Record<string, number>;
  const dw = where(f, { dates: true, before: true, q: true });
  const days = (await pool.query(
    `select to_char((a.created_at at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD') as d, count(*)::int as n,
            count(*) filter (where u.role = 'admin')::int as admin
       ${FROM} ${dw.sql ? `${dw.sql} and` : 'where'} a.created_at >= ((now() at time zone 'Asia/Kolkata')::date - 13)::timestamp at time zone 'Asia/Kolkata'
      group by 1 order by 1`, dw.args)).rows as { d: string; n: number; admin: number }[];
  return { items, nextBefore: more ? items[items.length - 1]!.id : null, counts, days };
}

const VERB: Record<string, string> = {
  'user.signup': 'signed up', 'user.submit_verification': 'sent details to verify', 'user.approve': 'approved', 'user.reject': 'rejected', 'user.suspend': 'suspended', 'user.restore': 'restored',
  'creator.profile_strength': 'set profile strength', 'campaign.approve': 'approved campaign', 'campaign.reject': 'rejected campaign', 'campaign.withdraw': 'withdrew campaign',
  'task.assign': 'assigned task', 'task.test_views': 'added test views', 'task.test_end': 'ended deadline early', 'claim.request': 'requested claim', 'claim.approve': 'approved claim',
  'claim.reject': 'rejected claim', 'redemption.approve': 'approved payout', 'redemption.reject': 'rejected payout', 'redemption.paid': 'marked payout paid', 'redemption.failed': 'marked payout failed',
  'payout.export': 'downloaded bank batch', 'setting.update': 'changed setting', 'plan.create': 'added plan', 'plan.update': 'changed plan', 'topup.update': 'changed quick top-up amounts',
  'pan.view': 'viewed PAN', 'payout_details.update': 'updated payout details', 'profile.update': 'updated profile', 'auth.password_change': 'changed password', 'auth.password_reset': 'reset password',
};

export async function auditCsv(pool: Pool, admin: SessionUser, f: AuditQuery): Promise<string> {
  isAdmin(admin);
  const w = where({ ...f, before: undefined });
  const rows = (await pool.query(`${SELECT} ${FROM} ${w.sql} order by a.id desc limit 5000`, w.args)).rows;
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const ist = (d: Date) => new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 19).replace('T', ' ');
  const val = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  const head = 'When (IST),Who,Role,Action,Target,Reason,Before,After,Record';
  return [head, ...rows.map((r) => [ist(new Date(r.created_at)), q(r.actor ?? 'System'), r.actor_role ?? 'system',
    q(VERB[r.action] ?? (String(r.action).startsWith('payment.') ? `payment ${String(r.action).slice(8)}` : r.action)), q(r.target), q(r.reason), q(val(r.before)), q(val(r.after)), r.id].join(','))].join('\n');
}

/** Settings anyone may read, so screens show the real payout days. */
export async function publicConfig(pool: Pool) {
  return { payoutWindow: { startDay: await getSetting<number>(pool, 'settlement_window_start_day', 24), endDay: await getSetting<number>(pool, 'settlement_window_end_day', 25) } };
}
