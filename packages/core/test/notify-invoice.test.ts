import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import { sendEmailCode,
  FakeGateway, brandInvoices, confirmCheckout, decideUser, enqueue, financialYear, flushNotifications, getInvoice, hashPassword, adminInvoicesCsv,
  notifyExpiringSubscriptions, registerBrand, registerCreator, splitGst, startPlanPurchase, startTopup, type Mail, type Mailer, type SessionUser,
} from '../src/index.js';

let db: TestDb; let admin: SessionUser;
const gw = new FakeGateway();
let n = 0;
class Capture implements Mailer { sent: Mail[] = []; fail = false; async send(m: Mail) { if (this.fail) throw new Error('smtp down'); this.sent.push(m); } }

async function brandWith(gstin?: string): Promise<SessionUser> {
  const email = `b${++n}@example.test`;
  const id = await registerBrand(db.pool, { email, password: 'Passw0rd12345', displayName: 'Meera Nair', businessName: 'Northwind', gstin });
  await decideUser(db.pool, admin, id, 'approve');
  return { id, role: 'brand', email, displayName: 'Meera Nair', status: 'approved' };
}
const planId = async (name: string) => (await db.pool.query('select id from plans where name = $1', [name])).rows[0].id as string;
async function pay(b: SessionUser, o: { gatewayOrderId: string }, pid: string) { return confirmCheckout(db.pool, gw, b, o.gatewayOrderId, pid, gw.sign(o.gatewayOrderId, pid)); }

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.pool.query(`insert into users (role, email, password_hash, display_name, status) values ('admin','admin@example.test',$1,'Admin','approved') returning id`, [await hashPassword('AdminPass123')]);
  admin = { id: r.rows[0].id, role: 'admin', email: 'admin@example.test', displayName: 'Admin', status: 'approved' };
}, 60_000);
afterAll(async () => { await db.drop(); });

describe('gst maths', () => {
  it('splits an inclusive amount into taxable value and tax that add back to the total', () => {
    const t = splitGst(499900, 18, 'intra_state');
    expect(t.taxable + t.cgst + t.sgst + t.igst).toBe(499900);
    expect(t.taxable).toBe(423644);
    expect(t.cgst + t.sgst).toBe(76256);
    expect(Math.abs(t.cgst - t.sgst)).toBeLessThanOrEqual(1);
    expect(t.igst).toBe(0);
  });
  it('uses IGST for another state', () => {
    const t = splitGst(100000, 18, 'inter_state');
    expect(t).toMatchObject({ cgst: 0, sgst: 0, igst: 15254, taxable: 84746 });
  });
  it('rolls the financial year over on 1 April IST', () => {
    expect(financialYear(new Date('2027-03-31T18:29:00Z'))).toBe('2026-27'); // 31 Mar 23:59 IST
    expect(financialYear(new Date('2027-03-31T18:30:00Z'))).toBe('2027-28'); // 1 Apr 00:00 IST
    expect(financialYear(new Date('2026-12-18T00:00:00Z'))).toBe('2026-27');
  });
});

describe('invoices', () => {
  it('issues a numbered invoice for a plan purchase with CGST and SGST for a same-state buyer', async () => {
    const b = await brandWith('29ABCDE1234F1Z5');
    await pay(b, await startPlanPurchase(db.pool, gw, b, await planId('Growth')), 'pay_i1');
    const list = await brandInvoices(db.pool, b);
    expect(list).toHaveLength(1);
    expect(list[0].invoiceNo).toMatch(/^RJ\/\d{4}-\d{2}\/\d{6}$/);
    expect(list[0].description).toBe('Growth plan, 12 months');
    expect(list[0].supplyType).toBe('intra_state');
    expect(Number(list[0].cgstPaise)).toBeGreaterThan(0);
    expect(Number(list[0].igstPaise)).toBe(0);
    expect(list[0].buyer.gstin).toBe('29ABCDE1234F1Z5');
  });
  it('uses IGST for a buyer GSTIN from another state', async () => {
    const b = await brandWith('27ABCDE1234F1Z5');
    await pay(b, await startPlanPurchase(db.pool, gw, b, await planId('Starter')), 'pay_i2');
    const [inv] = await brandInvoices(db.pool, b);
    expect(inv.supplyType).toBe('inter_state');
    expect(Number(inv.igstPaise)).toBeGreaterThan(0);
    expect(Number(inv.cgstPaise) + Number(inv.sgstPaise)).toBe(0);
  });
  it('numbers invoices without gaps, and a repeated webhook does not issue a second one', async () => {
    const b = await brandWith();
    const o = await startPlanPurchase(db.pool, gw, b, await planId('Starter'));
    await pay(b, o, 'pay_i3'); await pay(b, o, 'pay_i3');
    const t = await startTopup(db.pool, gw, b, 50000); await pay(b, t, 'pay_i4');
    expect((await brandInvoices(db.pool, b))).toHaveLength(2);
    const nos = (await db.pool.query('select invoice_no from invoices order by invoice_no')).rows.map((r) => Number(r.invoice_no.split('/')[2]));
    expect(nos).toEqual(nos.map((_, i) => i + 1));
  });
  it('lets a brand open only its own invoice, and an admin any', async () => {
    const a = await brandWith(); const b = await brandWith();
    await pay(a, await startPlanPurchase(db.pool, gw, a, await planId('Starter')), 'pay_i5');
    const [inv] = await brandInvoices(db.pool, a);
    await expect(getInvoice(db.pool, b, inv.id)).rejects.toMatchObject({ code: 'forbidden' });
    expect((await getInvoice(db.pool, admin, inv.id)).invoiceNo).toBe(inv.invoiceNo);
    const csv = await adminInvoicesCsv(db.pool, admin, '2000-01-01', '2100-01-01');
    expect(csv.split('\n')[0]).toContain('Invoice no');
    expect(csv.split('\n').length).toBeGreaterThan(3);
  });
  it('keeps the issued invoice unchanged when the brand later edits its profile', async () => {
    const b = await brandWith('29ABCDE1234F1Z5');
    await pay(b, await startPlanPurchase(db.pool, gw, b, await planId('Starter')), 'pay_i6');
    await db.pool.query(`update brand_profiles set business_name = 'Renamed Co' where user_id = $1`, [b.id]);
    expect((await brandInvoices(db.pool, b))[0].buyer.name).toBe('Northwind');
  });
});

describe('notifications', () => {
  it('queues a message at registration and sends it', async () => {
    const m = new Capture();
    await flushNotifications(db.pool, m, 500); // clear earlier backlog
    m.sent = [];
    const email = `c${++n}@example.test`;
    await registerCreator(db.pool, { email, password: 'Passw0rd12345', displayName: 'Asha Kumar' });
    const code = await sendEmailCode(db.pool, email);
    const r = await flushNotifications(db.pool, m);
    expect(r.sent).toBe(1);
    expect(m.sent[0]).toMatchObject({ to: email, subject: `Your CreatorPayin code: ${code}` });
    expect(m.sent[0]!.text).toContain('Hi Asha');
  });
  it('sends approval and rejection emails, with the reason', async () => {
    const m = new Capture(); await flushNotifications(db.pool, m, 500); m.sent = [];
    const e1 = `c${++n}@example.test`, e2 = `c${++n}@example.test`;
    const a = await registerCreator(db.pool, { email: e1, password: 'Passw0rd12345', displayName: 'Ok One' });
    const r = await registerCreator(db.pool, { email: e2, password: 'Passw0rd12345', displayName: 'No Two' });
    await decideUser(db.pool, admin, a, 'approve'); await decideUser(db.pool, admin, r, 'reject', 'Channel link does not open');
    await flushNotifications(db.pool, m, 500);
    expect(m.sent.find((x) => x.to === e1 && x.subject === 'Your account is verified')).toBeTruthy();
    expect(m.sent.find((x) => x.to === e2 && x.subject.startsWith('Your verification needs changes'))!.text).toContain('Channel link does not open');
  });
  it('emails the brand a payment receipt with the invoice number', async () => {
    const m = new Capture(); await flushNotifications(db.pool, m, 500); m.sent = [];
    const b = await brandWith(); await flushNotifications(db.pool, m, 500); m.sent = [];
    await pay(b, await startPlanPurchase(db.pool, gw, b, await planId('Starter')), 'pay_n1');
    await flushNotifications(db.pool, m);
    const mail = m.sent.find((x) => x.to === b.email)!;
    expect(mail.subject).toMatch(/Payment received/);
    expect(mail.text).toMatch(/RJ\/\d{4}-\d{2}\/\d{6}/);
  });
  it('retries a failed send later and gives up after five tries', async () => {
    const m = new Capture(); await flushNotifications(db.pool, m, 500);
    const email = `c${++n}@example.test`;
    await registerCreator(db.pool, { email, password: 'Passw0rd12345', displayName: 'Retry Me' }); await sendEmailCode(db.pool, email);
    m.fail = true;
    const r1 = await flushNotifications(db.pool, m);
    expect(r1).toMatchObject({ sent: 0, retried: 1 });
    for (let i = 0; i < 4; i++) { await db.pool.query(`update notifications set next_try_at = now() where status = 'queued'`); await flushNotifications(db.pool, m); }
    const row = (await db.pool.query(`select status, attempts, last_error from notifications where user_id = (select id from users where email = $1)`, [email])).rows[0];
    expect(row).toMatchObject({ status: 'failed', attempts: 5, last_error: 'smtp down' });
  });
  it('does not send twice when two servers flush at once', async () => {
    const m = new Capture(); await flushNotifications(db.pool, m, 500); m.sent = [];
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) { const e = `c${++n}@example.test`; ids.push(await registerCreator(db.pool, { email: e, password: 'Passw0rd12345', displayName: 'Race' })); await sendEmailCode(db.pool, e); }
    await Promise.all([flushNotifications(db.pool, m, 3), flushNotifications(db.pool, m, 3), flushNotifications(db.pool, m, 3)]);
    await flushNotifications(db.pool, m, 50);
    expect(m.sent.length).toBe(6);
    expect(new Set(m.sent.map((x) => x.to)).size).toBe(6);
  });
  it('sends nothing, and keeps the queue, when no mailer is configured', async () => {
    const email = `c${++n}@example.test`;
    await registerCreator(db.pool, { email, password: 'Passw0rd12345', displayName: 'Waiting' }); await sendEmailCode(db.pool, email);
    expect(await flushNotifications(db.pool, null)).toEqual({ sent: 0, failed: 0, retried: 0 });
    const q = await db.pool.query(`select count(*)::int as c from notifications where status = 'queued' and user_id = (select id from users where email = $1)`, [email]);
    expect(q.rows[0].c).toBe(1);
  });
  it('rejects an unknown template name', async () => {
    const id = (await db.pool.query(`select id from users limit 1`)).rows[0].id;
    await expect(enqueue(db.pool, id, 'nope.nope')).rejects.toThrow(/unknown notification template/);
  });
  it('reminds a brand once, a week before its plan ends', async () => {
    const b = await brandWith();
    await pay(b, await startPlanPurchase(db.pool, gw, b, await planId('Starter')), 'pay_n2');
    await db.pool.query(`update subscriptions set expires_at = now() + interval '5 days' where brand_id = $1`, [b.id]);
    expect(await notifyExpiringSubscriptions(db.pool)).toBeGreaterThanOrEqual(1);
    expect(await notifyExpiringSubscriptions(db.pool)).toBe(0);
  });
});
