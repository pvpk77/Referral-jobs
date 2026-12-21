import type { Pool, PoolClient } from 'pg';
import type { SessionUser } from './auth.js';
import { DomainError, forbidden, notFound } from './errors.js';
import { mediaUrl } from './uploads.js';

/** What a brand may see about a creator. No links, emails or phone numbers: deals stay on the platform. */
export interface CreatorCard {
  id: string; name: string; avatarUrl: string | null; city: string | null; languages: string[]; niches: string[];
  platforms: { platform: string; followers: number | null }[]; followers: number; avgViews: number | null;
  reliability: number; profileStrength: number; tasksDone: number; viewsDelivered: number; avgDeliveryPct: number | null;
  memberSince: string; saved: boolean; audience?: string | null;
}

const BASE = `
  select u.id, u.display_name, u.avatar_key, u.created_at, cp.city, cp.languages, cp.niches, cp.channels, cp.avg_views, cp.audience_notes,
         cp.reliability_score, cp.profile_strength,
         coalesce(st.done, 0) as done, coalesce(st.views, 0) as views, st.avg_pct,
         exists (select 1 from brand_saved_creators s where s.brand_id = $1 and s.creator_id = u.id) as saved
    from users u join creator_profiles cp on cp.user_id = u.id
    left join lateral (
      select count(*)::int as done, sum(cl.delivered_views)::bigint as views, round(avg(cl.delivery_pct))::int as avg_pct
        from claims cl where cl.creator_id = u.id and cl.status = 'approved') st on true
   where u.role = 'creator' and u.status = 'approved' and cp.listed`;

function toCard(x: Record<string, any>, full = false): CreatorCard {
  const ch = ((x.channels as { platform?: string; followers?: number }[]) ?? []).map((c) => ({ platform: c.platform || 'Other', followers: Number.isFinite(c.followers) ? Number(c.followers) : null }));
  return {
    id: x.id, name: x.display_name, avatarUrl: mediaUrl(x.avatar_key), city: x.city, languages: x.languages ?? [], niches: x.niches ?? [],
    platforms: ch, followers: ch.reduce((s, c) => s + (c.followers ?? 0), 0), avgViews: x.avg_views,
    reliability: x.reliability_score, profileStrength: x.profile_strength, tasksDone: x.done, viewsDelivered: Number(x.views), avgDeliveryPct: x.avg_pct,
    memberSince: x.created_at, saved: x.saved, ...(full ? { audience: x.audience_notes } : {}),
  };
}

export interface DirectoryQuery { q?: string; niche?: string; language?: string; city?: string; minViews?: number; sort?: 'best' | 'followers' | 'reliability' | 'delivered'; saved?: boolean }

export async function browseCreators(pool: Pool, brand: SessionUser, f: DirectoryQuery = {}): Promise<CreatorCard[]> {
  if (brand.role !== 'brand' && brand.role !== 'admin') throw forbidden();
  const where: string[] = []; const args: unknown[] = [brand.id];
  const add = (sql: string, v: unknown) => { args.push(v); where.push(sql.replace('?', `$${args.length}`)); };
  if (f.q?.trim()) add(`(u.display_name ilike ? or cp.city ilike $${args.length + 1} or array_to_string(cp.niches, ' ') ilike $${args.length + 1})`, `%${f.q.trim()}%`);
  if (f.niche) add(`? = any(cp.niches)`, f.niche);
  if (f.language) add(`? = any(cp.languages)`, f.language);
  if (f.city?.trim()) add(`cp.city ilike ?`, `%${f.city.trim()}%`);
  if (f.minViews) add(`coalesce(cp.avg_views, 0) >= ?`, f.minViews);
  if (f.saved) where.push(`exists (select 1 from brand_saved_creators s where s.brand_id = $1 and s.creator_id = u.id)`);
  const r = await pool.query(`${BASE}${where.length ? ` and ${where.join(' and ')}` : ''} limit 200`, args);
  const cards = r.rows.map((x) => toCard(x));
  const score = (c: CreatorCard) => c.reliability * 0.4 + c.profileStrength * 0.3 + Math.min(30, c.tasksDone * 6) + (c.avatarUrl ? 5 : 0);
  const by: Record<string, (a: CreatorCard, b: CreatorCard) => number> = {
    best: (a, b) => score(b) - score(a), followers: (a, b) => b.followers - a.followers,
    reliability: (a, b) => b.reliability - a.reliability, delivered: (a, b) => b.viewsDelivered - a.viewsDelivered,
  };
  return cards.sort(by[f.sort ?? 'best']);
}

export async function creatorCard(pool: Pool, brand: SessionUser, creatorId: string) {
  if (brand.role !== 'brand' && brand.role !== 'admin') throw forbidden();
  const r = await pool.query(`${BASE} and u.id = $2`, [brand.id, creatorId]);
  if (!r.rows[0]) throw notFound('creator');
  const work = await pool.query(
    `select c.category, cl.delivery_pct, cl.delivered_views, cl.decided_at from claims cl join tasks t on t.id = cl.task_id join campaigns c on c.id = t.campaign_id
      where cl.creator_id = $1 and cl.status = 'approved' order by cl.decided_at desc limit 8`, [creatorId]);
  return { ...toCard(r.rows[0], true), recent: work.rows.map((w) => ({ category: w.category, deliveryPct: w.delivery_pct, views: Number(w.delivered_views), at: w.decided_at })) };
}

export async function saveCreator(pool: Pool, brand: SessionUser, creatorId: string, on: boolean): Promise<void> {
  if (brand.role !== 'brand') throw forbidden();
  if (on) {
    const ok = await pool.query(`select 1 from users where id = $1 and role = 'creator' and status = 'approved'`, [creatorId]);
    if (!ok.rowCount) throw notFound('creator');
    await pool.query('insert into brand_saved_creators (brand_id, creator_id) values ($1, $2) on conflict do nothing', [brand.id, creatorId]);
  } else await pool.query('delete from brand_saved_creators where brand_id = $1 and creator_id = $2', [brand.id, creatorId]);
}

const MAX_PREFERRED = 5;

/** Adds creators a brand would like for one of its campaigns. Only while the campaign is not yet running. */
export async function setPreferredCreators(db: Pool | PoolClient, brand: SessionUser, campaignId: string, creatorIds: string[]): Promise<void> {
  if (brand.role !== 'brand') throw forbidden();
  const ids = [...new Set(creatorIds)];
  if (ids.length > MAX_PREFERRED) throw new DomainError('too_many', `pick up to ${MAX_PREFERRED} creators`);
  const c = (await db.query(
    `select c.status, (select t.status from tasks t where t.campaign_id = c.id) as task_status from campaigns c where c.id = $1 and c.brand_id = $2`, [campaignId, brand.id])).rows[0];
  if (!c) throw notFound('campaign');
  if (!['submitted', 'approved'].includes(c.status) || (c.task_status && c.task_status !== 'posted')) throw new DomainError('already_running', 'a creator is already working on this campaign');
  if (ids.length) {
    const ok = await db.query(`select count(*)::int n from users u join creator_profiles cp on cp.user_id = u.id where u.id = any($1) and u.role = 'creator' and u.status = 'approved' and cp.listed`, [ids]);
    if (ok.rows[0].n !== ids.length) throw new DomainError('bad_creator', 'one of those creators is not available');
  }
  await db.query('delete from campaign_preferred_creators where campaign_id = $1', [campaignId]);
  for (const id of ids) await db.query('insert into campaign_preferred_creators (campaign_id, creator_id) values ($1, $2)', [campaignId, id]);
}

/** Creators the brand asked for, keyed by campaign. For admin review cards and the brand's own campaign page. */
export async function preferredFor(pool: Pool, campaignIds: string[]): Promise<Map<string, { id: string; name: string; avatarUrl: string | null }[]>> {
  const out = new Map<string, { id: string; name: string; avatarUrl: string | null }[]>();
  if (!campaignIds.length) return out;
  const r = await pool.query(
    `select p.campaign_id, u.id, u.display_name, u.avatar_key from campaign_preferred_creators p join users u on u.id = p.creator_id where p.campaign_id = any($1) order by p.created_at`, [campaignIds]);
  for (const x of r.rows) { const l = out.get(x.campaign_id) ?? []; l.push({ id: x.id, name: x.display_name, avatarUrl: mediaUrl(x.avatar_key) }); out.set(x.campaign_id, l); }
  return out;
}
