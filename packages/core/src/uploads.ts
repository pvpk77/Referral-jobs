import type { Pool } from 'pg';
import type { SessionUser } from './auth.js';
import { DomainError, forbidden } from './errors.js';

export type UploadKind = 'avatar' | 'campaign' | 'proof';

/** Records a stored picture. Avatars also replace the person's current photo or logo. */
export async function recordUpload(pool: Pool, user: SessionUser, kind: UploadKind, key: string, bytes: number): Promise<void> {
  if (kind === 'campaign' && user.role !== 'brand') throw forbidden('brands only');
  if (kind === 'proof' && user.role !== 'creator') throw forbidden('creators only');
  await pool.query('insert into uploads (key, user_id, kind, bytes) values ($1, $2, $3, $4)', [key, user.id, kind, bytes]);
  if (kind === 'avatar') await pool.query('update users set avatar_key = $1 where id = $2', [key, user.id]);
}

/** A brand may attach only its own campaign pictures. */
export async function checkCampaignImage(pool: Pool, brandId: string, key: string | undefined | null): Promise<string | null> {
  if (!key) return null;
  const r = await pool.query(`select 1 from uploads where key = $1 and user_id = $2 and kind = 'campaign'`, [key, brandId]);
  if (!r.rowCount) throw new DomainError('bad_image', 'that picture was not found. Upload it again.');
  return key;
}

export const mediaUrl = (key: string | null | undefined) => (key ? `/api/media/${key}` : null);
