import type { Pool, PoolClient } from 'pg';
import { forbidden, notFound } from './errors.js';
import { getSetting } from './settings.js';
import type { SessionUser } from './auth.js';


/** Indian financial year (April to March) of a moment, in IST. Example: "2026-27". */
export function financialYear(d: Date): string {
  const ist = new Date(d.getTime() + 5.5 * 3600_000);
  const y = ist.getUTCFullYear(), m = ist.getUTCMonth() + 1;
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/**
 * Called inside the payment transaction, once the money is in. Returns the new receipt number.
 * No GST is charged: the full amount is the payment, so the tax columns are stored as zero.
 */
export async function issueInvoice(c: PoolClient, order: { id: string; brand_id: string; kind: string; plan_id: string | null; amount_paise: string | number }, now = new Date()): Promise<string> {
  const prefix = await getSetting<string>(c, 'invoice_prefix', 'CP');
  const seller = { name: await getSetting<string>(c, 'platform_legal_name', ''), address: await getSetting<string>(c, 'platform_address', '') };
  const b = (await c.query(
    `select u.display_name, u.email, bp.business_name, bp.address from users u left join brand_profiles bp on bp.user_id = u.id where u.id = $1`, [order.brand_id])).rows[0];
  const buyer = { name: b?.business_name ?? b?.display_name ?? '', address: b?.address ?? null, email: b?.email ?? null };

  let description = 'Wallet top-up (prepaid credit)';
  if (order.plan_id) {
    const p = (await c.query('select name, validity_months from plans where id = $1', [order.plan_id])).rows[0];
    if (p) description = order.kind === 'upgrade' ? `Upgrade to ${p.name} plan` : `${p.name} plan, ${p.validity_months} months`;
  }
  const total = Number(order.amount_paise);
  const fy = financialYear(now);
  const n = (await c.query(
    `insert into invoice_counters (fy, last) values ($1, 1) on conflict (fy) do update set last = invoice_counters.last + 1 returning last`, [fy])).rows[0].last as number;
  const invoiceNo = `${prefix}/${fy}/${String(n).padStart(6, '0')}`;
  await c.query(
    `insert into invoices (invoice_no, payment_order_id, brand_id, issued_at, description, gst_rate_pct, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, supply_type, seller, buyer)
     values ($1,$2,$3,$4,$5,0,$6,0,0,0,$6,'intra_state',$7,$8)`,
    [invoiceNo, order.id, order.brand_id, now, description, total, JSON.stringify(seller), JSON.stringify(buyer)]);
  return invoiceNo;
}

const cols = `id, invoice_no as "invoiceNo", issued_at as "issuedAt", description, total_paise::text as "totalPaise", seller, buyer`;

export async function brandInvoices(pool: Pool, brand: SessionUser) {
  return (await pool.query(`select ${cols} from invoices where brand_id = $1 order by issued_at desc limit 200`, [brand.id])).rows;
}

export async function getInvoice(pool: Pool, user: SessionUser, id: string) {
  const r = (await pool.query(`select ${cols}, brand_id as "brandId" from invoices where id = $1`, [id])).rows[0];
  if (!r) throw notFound('invoice');
  if (user.role !== 'admin' && r.brandId !== user.id) throw forbidden();
  return r;
}

/** Receipts issued between two dates, both days included, counted in Indian time. */
export async function adminInvoicesCsv(pool: Pool, admin: SessionUser, fromDay: string, toDay: string): Promise<string> {
  if (admin.role !== 'admin') throw forbidden();
  const rows = (await pool.query(
    `select invoice_no, issued_at, buyer->>'name' as buyer, buyer->>'email' as email, description, total_paise
       from invoices
      where issued_at >= ($1::date)::timestamp at time zone 'Asia/Kolkata'
        and issued_at < ($2::date + 1)::timestamp at time zone 'Asia/Kolkata'
      order by issued_at, invoice_no`, [fromDay, toDay])).rows;
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const day = (d: Date) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const head = 'Receipt no,Date,Paid by,Email,For,Amount (INR)';
  return [head, ...rows.map((r) => [r.invoice_no, day(r.issued_at), q(r.buyer), q(r.email), q(r.description), (Number(r.total_paise) / 100).toFixed(2)].join(','))].join('\n');
}
