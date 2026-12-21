import type { Pool } from 'pg';
import { TEMPLATES } from './notify.js';
import type { SessionUser } from './auth.js';

/** Which messages also appear in the bell. Password-reset mail is never shown here: it carries a secret link. */
const LINKS: Record<string, (role: string) => string | null> = {
  'user.approved': (r) => `/${r}`, 'user.rejected': (r) => `/${r}/verify`, 'user.verification_received': (r) => `/${r}/verify`,
  'task.assigned': () => '/creator', 'claim.approved': () => '/creator', 'claim.rejected': () => '/creator',
  'redemption.approved': (r) => `/${r}/payouts`, 'redemption.rejected': (r) => `/${r}/payouts`, 'redemption.paid': (r) => `/${r}/payouts`, 'redemption.failed': (r) => `/${r}/payouts`,
  'ticket.reply': (r) => `/${r}/support`,
  'campaign.approved': () => '/brand', 'campaign.rejected': () => '/brand', 'campaign.completed': () => '/brand', 'campaign.cancelled': () => '/brand',
  'payment.received': () => '/brand/plans', 'subscription.expiring': () => '/brand/plans',
};

export interface InboxItem { id: number; title: string; body: string; at: string; read: boolean; href: string | null }

export async function listInbox(pool: Pool, user: SessionUser, limit = 30): Promise<{ unread: number; items: InboxItem[] }> {
  const names = Object.keys(LINKS);
  const r = await pool.query(
    `select id, template, data, created_at, read_at from notifications where user_id = $1 and template = any($2) order by created_at desc limit $3`, [user.id, names, limit]);
  const unread = Number((await pool.query(`select count(*) as n from notifications where user_id = $1 and template = any($2) and read_at is null`, [user.id, names])).rows[0].n);
  const items = r.rows.map((x) => {
    const m = TEMPLATES[x.template as string]!(x.data as Record<string, unknown>, user.displayName);
    const body = m.text.split('\n').map((l) => l.trim()).filter((l) => l && !/^Hi /.test(l) && !/^Open /.test(l) && !/^https?:/.test(l)).join(' ').replace(/\s*Open [^:]*: \S+/g, '').replace(/\s*https?:\/\/\S+/g, '').trim().slice(0, 220);
    return { id: Number(x.id), title: m.subject, body, at: x.created_at as string, read: x.read_at !== null, href: LINKS[x.template as string]!(user.role) };
  });
  return { unread, items };
}

export async function markInboxRead(pool: Pool, user: SessionUser): Promise<void> {
  await pool.query('update notifications set read_at = now() where user_id = $1 and read_at is null', [user.id]);
}
