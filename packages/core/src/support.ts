import type { Pool } from 'pg';
import { withTransaction } from '@rj/db';
import { DomainError, forbidden, notFound } from './errors.js';
import type { SessionUser } from './auth.js';
import { enqueue } from './notify.js';

export async function createTicket(pool: Pool, user: SessionUser, subject: string, body: string): Promise<string> {
  if (!subject.trim() || !body.trim()) throw new DomainError('empty', 'subject and message are required');
  return withTransaction(pool, async (c) => {
    const t = await c.query(`insert into tickets (user_id, subject) values ($1, $2) returning id`, [user.id, subject.trim()]);
    await c.query(`insert into ticket_messages (ticket_id, author_id, body) values ($1, $2, $3)`, [t.rows[0].id, user.id, body.trim()]);
    return t.rows[0].id;
  });
}

async function accessible(pool: Pool, user: SessionUser, id: string) {
  const t = (await pool.query('select * from tickets where id = $1', [id])).rows[0];
  if (!t) throw notFound('ticket');
  if (user.role !== 'admin' && t.user_id !== user.id) throw forbidden();
  return t;
}

export async function replyTicket(pool: Pool, user: SessionUser, id: string, body: string): Promise<void> {
  if (!body.trim()) throw new DomainError('empty', 'message is required');
  const t = await accessible(pool, user, id);
  if (t.status === 'closed') throw new DomainError('closed', 'this ticket is closed', 409);
  await withTransaction(pool, async (c) => {
    await c.query(`insert into ticket_messages (ticket_id, author_id, body) values ($1, $2, $3)`, [id, user.id, body.trim()]);
    await c.query(`update tickets set status = $2, updated_at = now() where id = $1`, [id, user.role === 'admin' ? 'answered' : 'open']);
    if (user.role === 'admin') await enqueue(c, t.user_id, 'ticket.reply', { subject: t.subject });
  });
}

export async function closeTicket(pool: Pool, user: SessionUser, id: string): Promise<void> {
  await accessible(pool, user, id);
  await pool.query(`update tickets set status = 'closed', updated_at = now() where id = $1`, [id]);
}

export async function listTickets(pool: Pool, user: SessionUser, status?: string) {
  const r = await pool.query(
    `select t.id, t.subject, t.status, t.created_at, t.updated_at, u.display_name, u.role from tickets t join users u on u.id = t.user_id
      where ($1::text is null or t.user_id = $1::uuid) and ($2::text is null or t.status = $2::ticket_status) order by t.updated_at desc`,
    [user.role === 'admin' ? null : user.id, status ?? null]);
  return r.rows.map((x) => ({ id: x.id, subject: x.subject, status: x.status, createdAt: x.created_at, updatedAt: x.updated_at, from: x.display_name, role: x.role }));
}

export async function getTicket(pool: Pool, user: SessionUser, id: string) {
  const t = await accessible(pool, user, id);
  const m = await pool.query(
    `select m.id, m.body, m.created_at, u.display_name, u.role from ticket_messages m join users u on u.id = m.author_id where m.ticket_id = $1 order by m.id`, [id]);
  return { id: t.id, subject: t.subject, status: t.status, messages: m.rows.map((x) => ({ id: Number(x.id), body: x.body, at: x.created_at, author: x.display_name, role: x.role })) };
}
