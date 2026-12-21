import type { Pool } from 'pg';
import { withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { DomainError, forbidden } from './errors.js';
import type { SessionUser } from './auth.js';

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/;
export interface Channel { platform: string; url: string; followers?: number }
export interface ProfileInput {
  displayName?: string; phone?: string | null; emailNotifications?: boolean;
  // creator
  city?: string | null; languages?: string[]; avgViews?: number | null; listed?: boolean; niches?: string[]; channels?: Channel[]; audienceNotes?: string | null;
  // brand
  businessName?: string; businessType?: string | null; contactName?: string | null; website?: string | null; gstin?: string | null; address?: string | null;
}

export async function getMyProfile(pool: Pool, user: SessionUser) {
  if (user.role === 'admin') throw forbidden();
  const u = (await pool.query('select display_name as "displayName", email, phone, status::text as status, email_notifications as "emailNotifications" from users where id = $1', [user.id])).rows[0];
  if (user.role === 'creator') {
    const p = (await pool.query(
      `select city, languages, niches, channels, audience_notes as "audienceNotes", avg_views as "avgViews", listed, (pan_encrypted is not null) as "hasPan", profile_strength as "profileStrength", reliability_score as "reliabilityScore" from creator_profiles where user_id = $1`, [user.id])).rows[0];
    return { ...u, role: 'creator' as const, ...p };
  }
  const p = (await pool.query(
    `select business_name as "businessName", business_type as "businessType", contact_name as "contactName", website, gstin, address from brand_profiles where user_id = $1`, [user.id])).rows[0];
  return { ...u, role: 'brand' as const, ...p };
}

/** Only the fields sent are changed. What changed is written to the audit log so the verifying admin can see it. */
export async function updateMyProfile(pool: Pool, user: SessionUser, input: ProfileInput): Promise<void> {
  if (user.role === 'admin') throw forbidden();
  if (input.displayName !== undefined && !input.displayName.trim()) throw new DomainError('bad_name', 'name is required');
  if (input.phone && !/^[+\d][\d\s-]{6,18}$/.test(input.phone)) throw new DomainError('bad_phone', 'enter a valid phone number');
  if (user.role === 'brand') {
    if (input.businessName !== undefined && !input.businessName.trim()) throw new DomainError('bad_name', 'business name is required');
    if (input.gstin) {
      input.gstin = input.gstin.trim().toUpperCase();
      if (!GSTIN.test(input.gstin)) throw new DomainError('bad_gstin', 'that GSTIN does not look right (15 characters, like 29ABCDE1234F1Z5)');
    }
  }
  await withTransaction(pool, async (c) => {
    const before = await getMyProfile(c as unknown as Pool, user);
    const u: [string, unknown][] = [];
    if (input.displayName !== undefined) u.push(['display_name', input.displayName.trim()]);
    if (input.phone !== undefined) u.push(['phone', input.phone || null]);
    if (input.emailNotifications !== undefined) u.push(['email_notifications', input.emailNotifications]);
    if (u.length) await c.query(`update users set ${u.map(([k], i) => `${k} = $${i + 2}`).join(', ')} where id = $1`, [user.id, ...u.map(([, v]) => v)]);
    const p: [string, unknown][] = [];
    if (user.role === 'creator') {
      if (input.city !== undefined) p.push(['city', input.city || null]);
      if (input.languages !== undefined) p.push(['languages', input.languages]);
      if (input.niches !== undefined) p.push(['niches', input.niches]);
      if (input.channels !== undefined) p.push(['channels', JSON.stringify(input.channels)]);
      if (input.audienceNotes !== undefined) p.push(['audience_notes', input.audienceNotes || null]);
      if (input.avgViews !== undefined) p.push(['avg_views', input.avgViews]);
      if (input.listed !== undefined) p.push(['listed', input.listed]);
      if (p.length) await c.query(`update creator_profiles set ${p.map(([k], i) => `${k} = $${i + 2}`).join(', ')} where user_id = $1`, [user.id, ...p.map(([, v]) => v)]);
    } else {
      const map: [keyof ProfileInput, string][] = [['businessName', 'business_name'], ['businessType', 'business_type'], ['contactName', 'contact_name'], ['website', 'website'], ['gstin', 'gstin'], ['address', 'address']];
      for (const [k, col] of map) if (input[k] !== undefined) p.push([col, typeof input[k] === 'string' ? (input[k] as string).trim() || null : input[k]]);
      if (p.length) await c.query(`update brand_profiles set ${p.map(([k], i) => `${k} = $${i + 2}`).join(', ')} where user_id = $1`, [user.id, ...p.map(([, v]) => v)]);
    }
    const after = await getMyProfile(c as unknown as Pool, user);
    const changed = Object.keys(after).filter((k) => JSON.stringify((before as Record<string, unknown>)[k]) !== JSON.stringify((after as Record<string, unknown>)[k]));
    if (changed.length) await writeAudit(c, { actorId: user.id, action: 'profile.update', entity: 'user', entityId: user.id, before: Object.fromEntries(changed.map((k) => [k, (before as Record<string, unknown>)[k]])), after: Object.fromEntries(changed.map((k) => [k, (after as Record<string, unknown>)[k]])) });
  });
}
