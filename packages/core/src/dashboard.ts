import type { Pool } from 'pg';
import { forbidden } from './errors.js';
import { getSetting } from './settings.js';
import { mediaUrl } from './uploads.js';
import type { SessionUser } from './auth.js';

export type PulsePeriod = 'day' | 'week' | 'month';
const SPAN: Record<PulsePeriod, { len: string; step: string; points: number; fmt: string }> = {
  day: { len: '24 hours', step: '1 hour', points: 24, fmt: 'HH24' },
  week: { len: '7 days', step: '1 day', points: 7, fmt: 'YYYY-MM-DD' },
  month: { len: '30 days', step: '1 day', points: 30, fmt: 'YYYY-MM-DD' },
};

export interface Attention { kind: 'behind' | 'not_started' | 'ending_low' | 'spike' | 'low_quality' | 'failed_payout' | 'low_wallet'; severity: 'high' | 'medium'; title: string; detail: string; href: string }

/** Everything the admin overview shows, in one call: to-do with waiting times, problems, payout window, pulse, quality, live, top. */
export async function adminDashboard(pool: Pool, admin: SessionUser, period: PulsePeriod = 'week', now = new Date()) {
  if (admin.role !== 'admin') throw forbidden();
  const one = async <T = Record<string, unknown>>(sql: string, args: unknown[] = []) => (await pool.query(sql, args)).rows[0] as T;
  const many = async <T = Record<string, unknown>>(sql: string, args: unknown[] = []) => (await pool.query(sql, args)).rows as T[];

  // ---- 1. to-do, with how long the oldest item has waited
  const q = (sql: string) => one<{ n: string; oldest: string | null }>(sql);
  const todo = [
    { key: 'registrations', ...(await q(`select count(*) n, min(verification_submitted_at) oldest from users where status = 'pending' and role <> 'admin' and verification_submitted_at is not null`)) },
    { key: 'campaigns', ...(await q(`select count(*) n, min(created_at) oldest from campaigns where status = 'submitted'`)) },
    { key: 'tasks', ...(await q(`select count(*) n, min(created_at) oldest from tasks where status = 'posted'`)) },
    { key: 'claims', ...(await q(`select count(*) n, min(requested_at) oldest from claims where status = 'pending'`)) },
    { key: 'views', ...(await q(`select count(*) n, min(created_at) oldest from view_reports where status = 'pending'`)) },
    { key: 'payouts', ...(await q(`select count(*) n, min(created_at) oldest from redemption_requests where status = 'open'`)) },
    { key: 'topay', ...(await q(`select count(*) n, min(coalesce(decided_at, created_at)) oldest from redemption_requests where status = 'approved'`)) },
    { key: 'tickets', ...(await q(`select count(*) n, min(updated_at) oldest from tickets where status = 'open'`)) },
  ].map((t) => ({ key: t.key, count: Number(t.n), oldestAt: t.oldest }));

  // ---- running tasks, with pace
  const running = await many<{ id: string; title: string; status: string; views_target: number; eligible_views: number; min_delivery_pct: number; deadline_at: string; started: string; creator: string | null; creator_id: string | null; brand: string | null; reward_paise: string }>(
    `select t.id, c.title, t.status, t.views_target, t.eligible_views, t.min_delivery_pct, t.deadline_at, a.created_at as started, u.display_name as creator, u.id as creator_id, bp.business_name as brand, t.reward_paise
       from tasks t join campaigns c on c.id = t.campaign_id join task_assignments a on a.task_id = t.id and a.status = 'active'
       left join users u on u.id = a.creator_id left join brand_profiles bp on bp.user_id = c.brand_id
      where t.status in ('assigned', 'in_progress')`);
  const nowMs = now.getTime();
  const paced = running.map((t) => {
    const start = new Date(t.started).getTime(); const end = new Date(t.deadline_at).getTime();
    const elapsed = Math.max(0, Math.min(1, (nowMs - start) / Math.max(1, end - start)));
    const done = Number(t.eligible_views) / Math.max(1, t.views_target);
    const projected = elapsed > 0.05 ? done / elapsed : null; // share of the target it would reach at this pace
    return { ...t, elapsed, done, projected, hoursLeft: (end - nowMs) / 3_600_000, ageDays: (nowMs - start) / 86_400_000 };
  });
  const behind = paced.filter((t) => t.elapsed >= 0.2 && t.projected !== null && t.projected < 0.8 && t.done < 1);

  // ---- 2. needs attention
  const attention: Attention[] = [];
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  for (const t of paced.filter((x) => x.ageDays >= 2 && Number(x.eligible_views) === 0))
    attention.push({ kind: 'not_started', severity: 'high', title: `${t.creator ?? 'The creator'} has not started`, detail: `${t.title}: no views ${Math.floor(t.ageDays)} days after assigning`, href: `/admin/tasks?p=${t.id}` });
  for (const t of paced.filter((x) => x.hoursLeft > 0 && x.hoursLeft <= 48 && x.done < (x.min_delivery_pct ?? 30) / 100))
    attention.push({ kind: 'ending_low', severity: 'high', title: 'Ends soon, under the minimum', detail: `${t.title}: ${pct(t.done)} delivered, ${Math.max(1, Math.round(t.hoursLeft))} hours left`, href: `/admin/tasks?p=${t.id}` });
  for (const t of behind.filter((x) => !(x.ageDays >= 2 && Number(x.eligible_views) === 0) && !(x.hoursLeft <= 48 && x.done < (x.min_delivery_pct ?? 30) / 100)))
    attention.push({ kind: 'behind', severity: 'medium', title: 'Behind schedule', detail: `${t.title}: on pace for about ${pct(Math.min(1, t.projected ?? 0))} of the target`, href: `/admin/tasks?p=${t.id}` });
  const traffic = await many<{ task_id: string; title: string; total: string; ok: string; peak: string }>(
    `select v.task_id, c.title, count(*) total, count(*) filter (where v.eligible) ok,
            max(d.n) peak
       from view_events v join tasks t on t.id = v.task_id join campaigns c on c.id = t.campaign_id
       left join lateral (select count(*) n from view_events x where x.task_id = v.task_id and x.eligible group by (x.created_at at time zone 'Asia/Kolkata')::date order by 1 desc limit 1) d on true
      where t.status in ('assigned','in_progress','target_reached','claim_requested') and v.created_at > now() - interval '14 days'
      group by v.task_id, c.title`);
  for (const t of traffic) {
    const total = Number(t.total), ok = Number(t.ok), peak = Number(t.peak ?? 0);
    const days = Number((await one<{ n: string }>(`select count(distinct (created_at at time zone 'Asia/Kolkata')::date) n from view_events where task_id = $1 and eligible`, [t.task_id])).n);
    if (total >= 50 && ok / total < 0.6) attention.push({ kind: 'low_quality', severity: 'high', title: 'Low quality traffic', detail: `${t.title}: only ${pct(ok / total)} of visits counted`, href: `/admin/tasks?p=${t.task_id}` });
    else if (ok >= 100 && days >= 2 && peak / ok > 0.6) attention.push({ kind: 'spike', severity: 'medium', title: 'Sudden spike in views', detail: `${t.title}: ${pct(peak / ok)} of counted views came in on one day`, href: `/admin/tasks?p=${t.task_id}` });
  }
  const failed = await many<{ id: string; name: string; amount_paise: string }>(
    `select r.id, coalesce(bp.business_name, u.display_name) name, r.amount_paise from redemption_requests r join users u on u.id = r.user_id left join brand_profiles bp on bp.user_id = u.id
      where r.status = 'failed' and coalesce(r.decided_at, r.created_at) > now() - interval '14 days'
        and not exists (select 1 from redemption_requests n where n.user_id = r.user_id and n.created_at > r.created_at)`);
  for (const f of failed) attention.push({ kind: 'failed_payout', severity: 'high', title: 'Transfer failed', detail: `₹${(Number(f.amount_paise) / 100).toLocaleString('en-IN')} to ${f.name} did not go through and was not asked again`, href: '/admin/redemptions' });
  const low = await many<{ id: string; name: string; bal: string; n: string }>(
    `select u.id, coalesce(bp.business_name, u.display_name) name, k.balance_paise bal, (select count(*) from campaigns c where c.brand_id = u.id and c.status in ('approved','live')) n
       from users u join accounts k on k.owner_user_id = u.id and k.kind = 'brand_wallet' left join brand_profiles bp on bp.user_id = u.id
      where u.role = 'brand' and u.status = 'approved' and k.balance_paise < 50000
        and exists (select 1 from campaigns c where c.brand_id = u.id and c.status in ('approved','live'))`);
  for (const b of low) attention.push({ kind: 'low_wallet', severity: 'medium', title: 'Low wallet', detail: `${b.name} has ₹${(Number(b.bal) / 100).toLocaleString('en-IN')} left and ${b.n} running ${Number(b.n) === 1 ? 'campaign' : 'campaigns'}`, href: `/admin/brands?p=${b.id}` });
  attention.sort((a, b) => Number(b.severity === 'high') - Number(a.severity === 'high'));

  // ---- 3. payout window
  const ws = Number(await getSetting(pool, 'settlement_window_start_day', 24)); const we = Number(await getSetting(pool, 'settlement_window_end_day', 25));
  const ist = new Date(nowMs + 5.5 * 3_600_000); const y = ist.getUTCFullYear(), m = ist.getUTCMonth(), d = ist.getUTCDate();
  const open = d >= ws && d <= we;
  const next = open ? Date.UTC(y, m, d) : d < ws ? Date.UTC(y, m, ws) : Date.UTC(y, m + 1, ws);
  const daysUntil = open ? 0 : Math.round((next - Date.UTC(y, m, d)) / 86_400_000);
  const money = await one<Record<string, string>>(
    `select (select coalesce(sum(balance_paise),0) from accounts where kind in ('creator_wallet','redemption_hold')) owed,
            (select coalesce(sum(r.amount_paise),0) from redemption_requests r join users u on u.id = r.user_id where r.status = 'approved' and u.role = 'creator') approved_creators,
            (select count(*) from redemption_requests r join users u on u.id = r.user_id where r.status = 'approved' and u.role = 'creator') approved_creators_n,
            (select coalesce(sum(r.amount_paise),0) from redemption_requests r join users u on u.id = r.user_id where r.status in ('open','approved') and u.role = 'brand') refunds,
            (select count(*) from redemption_requests r join users u on u.id = r.user_id where r.status in ('open','approved') and u.role = 'brand') refunds_n,
            (select coalesce(sum(r.amount_paise),0) from redemption_requests r join users u on u.id = r.user_id where r.status = 'open' and u.role = 'creator') requested,
            (select coalesce(sum(reward_paise),0) from tasks where status in ('assigned','in_progress','target_reached','claim_requested')) earning`);
  const payoutWindow = { open, startDay: ws, endDay: we, nextDate: new Date(next).toISOString().slice(0, 10), daysUntil,
    owedPaise: Number(money.owed), approvedPaise: Number(money.approved_creators), approvedCount: Number(money.approved_creators_n),
    requestedPaise: Number(money.requested), refundsPaise: Number(money.refunds), refundsCount: Number(money.refunds_n), earningPaise: Number(money.earning) };

  // ---- 4. pulse: this period against the one before, with a series for the current one
  const s = SPAN[period];
  const metric = async (sql: string) => {
    const r = await one<{ cur: string; prev: string }>(`select (${sql.replace(/\$FROM/g, `now() - interval '${s.len}'`).replace(/\$TO/g, 'now()')}) cur, (${sql.replace(/\$FROM/g, `now() - 2 * interval '${s.len}'`).replace(/\$TO/g, `now() - interval '${s.len}'`)}) prev`);
    return { current: Number(r.cur), previous: Number(r.prev) };
  };
  const series = async (sql: string) => (await many<{ v: string }>(
    `select coalesce((${sql}), 0) v from generate_series(date_trunc('${period === 'day' ? 'hour' : 'day'}', now()) - interval '${s.step}' * ${s.points - 1}, date_trunc('${period === 'day' ? 'hour' : 'day'}', now()), interval '${s.step}') b`)).map((x) => Number(x.v));
  const B = `b and $C < b + interval '${s.step}'`;
  const labels = (await many<{ l: string }>(`select to_char(b at time zone 'Asia/Kolkata', '${s.fmt}') l from generate_series(date_trunc('${period === 'day' ? 'hour' : 'day'}', now()) - interval '${s.step}' * ${s.points - 1}, date_trunc('${period === 'day' ? 'hour' : 'day'}', now()), interval '${s.step}') b`)).map((x) => x.l);
  const pulse = {
    period, labels,
    earned: { ...(await metric(`select coalesce(sum(charge_paise - reward_paise),0) from claims where status = 'approved' and decided_at >= $FROM and decided_at < $TO`)),
      series: await series(`select sum(charge_paise - reward_paise) from claims where status = 'approved' and decided_at >= ${B.replace('$C', 'decided_at')}`) },
    moneyIn: { ...(await metric(`select coalesce(sum(amount_paise),0) from payment_orders where status in ('paid','review') and coalesce(paid_at, created_at) >= $FROM and coalesce(paid_at, created_at) < $TO`)),
      series: await series(`select sum(amount_paise) from payment_orders where status in ('paid','review') and coalesce(paid_at, created_at) >= ${B.replace('$C', 'coalesce(paid_at, created_at)')}`) },
    views: { ...(await metric(`select count(*) from view_events where eligible and created_at >= $FROM and created_at < $TO`)),
      series: await series(`select count(*) from view_events where eligible and created_at >= ${B.replace('$C', 'created_at')}`) },
    visits: { ...(await metric(`select count(*) from view_events where created_at >= $FROM and created_at < $TO`)),
      series: await series(`select count(*) from view_events where created_at >= ${B.replace('$C', 'created_at')}`) },
    campaigns: { ...(await metric(`select count(*) from campaigns where created_at >= $FROM and created_at < $TO`)),
      series: await series(`select count(*) from campaigns where created_at >= ${B.replace('$C', 'created_at')}`) },
    activeCreators: await metric(`select count(distinct a.creator_id) from view_events v join task_assignments a on a.task_id = v.task_id and a.status = 'active' where v.eligible and v.created_at >= $FROM and v.created_at < $TO`),
    activeBrands: await metric(`select count(distinct c.brand_id) from view_events v join tasks t on t.id = v.task_id join campaigns c on c.id = t.campaign_id where v.eligible and v.created_at >= $FROM and v.created_at < $TO`),
  };

  // ---- 5. traffic quality for the period
  const qual = await many<{ reason: string | null; eligible: boolean; is_bot: boolean; n: string }>(
    `select reason, eligible, is_bot, count(*) n from view_events where created_at > now() - interval '${s.len}' group by 1, 2, 3`);
  const bucket = (f: (x: (typeof qual)[number]) => boolean) => qual.filter(f).reduce((a, x) => a + Number(x.n), 0);
  const quality = {
    total: bucket(() => true), counted: bucket((x) => x.eligible),
    repeats: bucket((x) => !x.eligible && x.reason === 'duplicate'), bots: bucket((x) => !x.eligible && (x.reason === 'bot' || x.is_bot)),
    otherCountries: bucket((x) => !x.eligible && x.reason === 'geo'), late: bucket((x) => !x.eligible && (x.reason === 'target_met' || x.reason === 'closed')),
  };

  // ---- 6. live campaigns at a glance
  const live = {
    running: paced.length, behind: behind.length, onTrack: paced.length - behind.length,
    endingThisWeek: paced.filter((t) => t.hoursLeft > 0 && t.hoursLeft <= 24 * 7).length,
    waitingForCreator: todo.find((t) => t.key === 'tasks')!.count,
    avgProgress: paced.length ? paced.reduce((a, t) => a + Math.min(1, t.done), 0) / paced.length : 0,
    soonest: paced.filter((t) => t.hoursLeft > 0).sort((a, b) => a.hoursLeft - b.hoursLeft).slice(0, 6)
      .map((t) => ({ id: t.id, title: t.title, creator: t.creator, brand: t.brand, done: Math.min(1, t.done), hoursLeft: t.hoursLeft, behind: behind.includes(t) })),
  };

  // ---- 7. top performers this month
  const topCreators = (await many<{ id: string; name: string; avatar_key: string | null; views: string; earned: string }>(
    `select u.id, u.display_name name, u.avatar_key, count(v.*) views,
            (select coalesce(sum(reward_paise),0) from claims c where c.creator_id = u.id and c.status = 'approved' and c.decided_at > now() - interval '30 days') earned
       from view_events v join task_assignments a on a.task_id = v.task_id join users u on u.id = a.creator_id
      where v.eligible and v.created_at > now() - interval '30 days' group by u.id order by views desc limit 3`))
    .map((x) => ({ id: x.id, name: x.name, avatarUrl: mediaUrl(x.avatar_key), views: Number(x.views), earnedPaise: Number(x.earned) }));
  const topBrands = (await many<{ id: string; name: string; avatar_key: string | null; spent: string; campaigns: string }>(
    `select u.id, coalesce(bp.business_name, u.display_name) name, u.avatar_key,
            (select coalesce(sum(cl.charge_paise),0) from claims cl join tasks t on t.id = cl.task_id join campaigns c on c.id = t.campaign_id where c.brand_id = u.id and cl.status = 'approved' and cl.decided_at > now() - interval '30 days') spent,
            (select count(*) from campaigns c where c.brand_id = u.id and c.created_at > now() - interval '30 days') campaigns
       from users u left join brand_profiles bp on bp.user_id = u.id where u.role = 'brand' and u.status = 'approved'`))
    .map((x) => ({ id: x.id, name: x.name, avatarUrl: mediaUrl(x.avatar_key), spentPaise: Number(x.spent), campaigns: Number(x.campaigns) }))
    .filter((x) => x.spentPaise > 0 || x.campaigns > 0).sort((a, b) => b.spentPaise - a.spentPaise || b.campaigns - a.campaigns).slice(0, 3);

  return { todo, attention: attention.slice(0, 8), attentionTotal: attention.length, payoutWindow, pulse, quality, live, top: { creators: topCreators, brands: topBrands } };
}
