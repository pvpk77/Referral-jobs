import nodemailer from 'nodemailer';
import type { Pool, PoolClient } from 'pg';
import { withTransaction } from '@rj/db';

type Q = Pool | PoolClient;
export interface Mail { to: string; subject: string; text: string }
export interface Mailer { send(m: Mail): Promise<void> }

const inr = (paise: unknown) => '₹' + (Number(paise) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const date = (v: unknown) => new Date(String(v)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const app = () => process.env.APP_URL ?? '';
const why = (d: Record<string, unknown>) => (d.reason ? `\nReason: ${d.reason}\n` : '');

type Render = (d: Record<string, unknown>, name: string) => { subject: string; text: string };

/** Every message the platform sends. Plain text, short, one job each. */
export const TEMPLATES: Record<string, Render> = {
  'user.registered': (_d, n) => ({ subject: 'We received your registration', text: `Hi ${n},\n\nThanks for registering. Our team will check your details and email you once your account is approved.\n` }),
  'user.approved': (_d, n) => ({ subject: 'Your account is verified', text: `Hi ${n},

Your account is verified and everything is unlocked. Open your dashboard: ${app()}/login
` }),
  'user.rejected': (d, n) => ({ subject: 'Your verification needs changes', text: `Hi ${n},\n\nWe could not verify your account yet.${d.reason ? ` Reason: ${d.reason}` : ''}\n\nSign in, fix the details and send the form again: ${app()}/login\n` }),
  'payment.received': (d, n) => ({ subject: `Payment received: ${inr(d.amountPaise)}`, text: `Hi ${n},\n\nWe received ${inr(d.amountPaise)}. It is now in your wallet${d.invoiceNo ? `. Receipt ${d.invoiceNo} is under Receipts` : ''}.\n` }),
  'payment.review': (d, n) => ({ subject: 'Your payment needs a check', text: `Hi ${n},\n\nWe received ${inr(d.amountPaise)} but need to check it before it appears as expected. Our team will sort it out. No action needed from you.\n` }),
  'campaign.approved': (d, n) => ({ subject: `Campaign approved: ${d.title}`, text: `Hi ${n},\n\n"${d.title}" is approved. It will be handed to a creator shortly.\n` }),
  'campaign.rejected': (d, n) => ({ subject: `Campaign not approved: ${d.title}`, text: `Hi ${n},\n\n"${d.title}" was not approved. Your budget of ${inr(d.budgetPaise)} is back in your wallet.\n${why(d)}` }),
  'task.assigned': (d, n) => ({ subject: `New task for you: ${d.title}`, text: `Hi ${n},\n\nYou have a new task: "${d.title}".\nTarget: ${d.viewsTarget} views. Reward: ${inr(d.rewardPaise)}. Deadline: ${date(d.deadlineAt)}.\n\nOpen your tasks to copy your link: ${app()}/creator\n` }),
  'views.approved': (d, n) => ({ subject: `Views updated: ${d.title}`, text: `Hi ${n},\n\nWe checked your post for "${d.title}". ${Number(d.views).toLocaleString('en-IN')} views ${d.edited ? 'were counted after our check' : 'are now counted'} toward the task.\n` }),
  'views.rejected': (d, n) => ({ subject: `View count not accepted: ${d.title}`, text: `Hi ${n},\n\nWe could not accept the ${Number(d.views).toLocaleString('en-IN')} views you sent for "${d.title}".\n${why(d)}\nSend a new count with a clear screenshot from the task page.\n` }),
  'claim.approved': (d, n) => ({ subject: `Reward approved: ${inr(d.rewardPaise)}`, text: `Hi ${n},\n\nYour reward for "${d.title}" is approved: ${inr(d.rewardPaise)}${Number(d.deliveryPct) < 100 ? ` (${d.deliveryPct}% of the target was delivered)` : ''}. It is now in your wallet.\n` }),
  'claim.rejected': (d, n) => ({ subject: `Reward not approved: ${d.title}`, text: `Hi ${n},\n\nWe could not approve your reward for "${d.title}".\n${why(d)}` }),
  'campaign.completed': (d, n) => ({ subject: `Campaign finished: ${d.title}`, text: `Hi ${n},\n\n"${d.title}" is finished. ${d.deliveredViews} of ${d.targetViews} views were delivered. You were charged ${inr(d.chargePaise)}${Number(d.refundPaise) > 0 ? ` and ${inr(d.refundPaise)} went back to your wallet` : ''}.\n` }),
  'campaign.cancelled': (d, n) => ({ subject: `Campaign stopped: ${d.title}`, text: `Hi ${n},\n\n"${d.title}" was stopped after the traffic check. Your budget of ${inr(d.budgetPaise)} is back in your wallet.\n` }),
  'redemption.approved': (d, n) => ({ subject: 'Payout request approved', text: `Hi ${n},\n\nYour payout request of ${inr(d.amountPaise)} is approved. We will send it to your saved bank or UPI details and email you when it is paid.\n` }),
  'redemption.rejected': (d, n) => ({ subject: 'Payout request not approved', text: `Hi ${n},\n\nYour payout request of ${inr(d.amountPaise)} was not approved. The money is back in your wallet.\n${why(d)}` }),
  'redemption.paid': (d, n) => ({ subject: `Payout sent: ${inr(d.amountPaise)}`, text: `Hi ${n},\n\nWe sent ${inr(d.amountPaise)} to your saved bank or UPI details. Reference: ${d.reference}.\n` }),
  'redemption.failed': (d, n) => ({ subject: 'Payout could not be sent', text: `Hi ${n},\n\nThe transfer of ${inr(d.amountPaise)} did not go through. The money is back in your wallet. Check your payout details and request again when the next window opens.\n${why(d)}` }),
  'ticket.reply': (d, n) => ({ subject: `Reply to your ticket: ${d.subject}`, text: `Hi ${n},\n\nOur team replied to "${d.subject}". Open Support to read it: ${app()}/${d.role}/support\n` }),
  'auth.verify_code': (d, n) => ({ subject: `Your CreatorPayin code: ${d.code}`, text: `Hi ${n},\n\nYour code is ${d.code}. Enter it on the sign-up page to confirm your email. It works for ${d.minutes} minutes.\n\nIf you did not sign up for CreatorPayin, ignore this email.` }),
  'user.verification_received': (_d, n) => ({ subject: 'We received your verification', text: `Hi ${n},\n\nThanks. Our team is checking your details, usually within a day. We will email you when it is done.` }),
  'auth.reset': (d, n) => ({ subject: 'Reset your CreatorPayin password', text: `Hi ${n},\n\nSomeone asked to reset the password for this account. If it was you, open this link within 1 hour and choose a new password:\n${app()}/reset-password?token=${d.token}\n\nIf it was not you, ignore this email. Your password stays the same.\n` }),
  'auth.password_changed': (_d, n) => ({ subject: 'Your password was changed', text: `Hi ${n},\n\nThe password for your CreatorPayin account was just changed, and you were signed out everywhere else.\nIf this was not you, reply to this email right away.\n` }),
  'subscription.expiring': (d, n) => ({ subject: 'Your plan ends soon', text: `Hi ${n},\n\nYour ${d.plan} plan ends on ${date(d.expiresAt)}. Campaigns already running will finish. New ones are blocked after that date.\n` }),
};

/** Queue a message in the same transaction as the change it reports on, so it exists only if the change does. */
export async function enqueue(q: Q, userId: string, template: string, data: Record<string, unknown> = {}): Promise<void> {
  if (!TEMPLATES[template]) throw new Error(`unknown notification template ${template}`);
  await q.query('insert into notifications (user_id, template, data) values ($1, $2, $3)', [userId, template, JSON.stringify(data)]);
}

class ConsoleMailer implements Mailer {
  async send(m: Mail) { console.log(`[mail:dev] to=${m.to} subject="${m.subject}"`); }
}

/** SMTP_URL like smtps://user:pass@email-smtp.ap-south-1.amazonaws.com:465 (Amazon SES SMTP works). Without it, dev logs and production sends nothing. */
export function mailerFromEnv(): Mailer | null {
  const url = process.env.SMTP_URL;
  if (!url) return process.env.NODE_ENV === 'production' ? null : new ConsoleMailer();
  const t = nodemailer.createTransport(url);
  const from = process.env.MAIL_FROM ?? 'CreatorPayin <no-reply@localhost>';
  return { send: async (m) => { await t.sendMail({ from, to: m.to, subject: m.subject, text: m.text }); } };
}

export interface FlushResult { sent: number; failed: number; retried: number }

/** Sends due messages. Safe to run on several servers at once: rows are claimed with SKIP LOCKED. */
export async function flushNotifications(pool: Pool, mailer: Mailer | null, limit = 50): Promise<FlushResult> {
  const res: FlushResult = { sent: 0, failed: 0, retried: 0 };
  if (!mailer) return res;
  await withTransaction(pool, async (c) => {
    const rows = (await c.query(
      `select n.id, n.template, n.data, n.attempts, u.email, u.display_name, u.role::text as role, u.email_notifications as wants
         from notifications n join users u on u.id = n.user_id
        where n.status = 'queued' and n.next_try_at <= now()
        order by n.id limit $1 for update of n skip locked`, [limit])).rows;
    for (const n of rows) {
      if (!n.wants && !String(n.template).startsWith('auth.')) {
        await c.query(`update notifications set status = 'skipped' where id = $1`, [n.id]);
        continue;
      }
      try {
        const render = TEMPLATES[n.template];
        if (!render) throw new Error(`unknown template ${n.template}`);
        const m = render({ ...n.data, role: n.role }, String(n.display_name).split(' ')[0] ?? '');
        await mailer.send({ to: n.email, subject: m.subject, text: m.text });
        await c.query(`update notifications set status = 'sent', sent_at = now(), attempts = attempts + 1, last_error = null, data = case when template = 'auth.reset' then '{}'::jsonb else data end where id = $1`, [n.id]);
        res.sent++;
      } catch (e) {
        const attempts = n.attempts + 1;
        const give = attempts >= 5;
        await c.query(
          `update notifications set attempts = $2, last_error = $3, status = $4, next_try_at = now() + make_interval(mins => $5) where id = $1`,
          [n.id, attempts, String((e as Error).message).slice(0, 300), give ? 'failed' : 'queued', 2 ** attempts]);
        give ? res.failed++ : res.retried++;
      }
    }
  });
  return res;
}

/** One reminder per subscription, a week before it ends. */
export async function notifyExpiringSubscriptions(pool: Pool, now = new Date()): Promise<number> {
  const r = await pool.query(
    `insert into notifications (user_id, template, data)
     select s.brand_id, 'subscription.expiring', jsonb_build_object('subscriptionId', s.id::text, 'plan', p.name, 'expiresAt', s.expires_at)
       from subscriptions s join plans p on p.id = s.plan_id
      where s.status = 'active' and s.expires_at > $1 and s.expires_at <= $1::timestamptz + interval '7 days'
        and not exists (select 1 from notifications n where n.template = 'subscription.expiring' and n.data->>'subscriptionId' = s.id::text)`, [now]);
  return r.rowCount ?? 0;
}
