import type { Pool, PoolClient } from 'pg';
import { forbidden, notFound } from './errors.js';
import { getSetting } from './settings.js';
import type { SessionUser } from './auth.js';

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/;

/** Indian financial year (April to March) of a moment, in IST. Example: "2026-27". */
export function financialYear(d: Date): string {
  const ist = new Date(d.getTime() + 5.5 * 3600_000);
  const y = ist.getUTCFullYear(), m = ist.getUTCMonth() + 1;
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export interface TaxSplit { taxable: number; cgst: number; sgst: number; igst: number; total: number; supply: 'intra_state' | 'inter_state' }

/** The amount paid already includes GST. Splits it into taxable value and tax, in whole paise. */
export function splitGst(totalPaise: number, ratePct: number, supply: 'intra_state' | 'inter_state'): TaxSplit {
  const taxable = Math.round((totalPaise * 100) / (100 + ratePct));
  const tax = totalPaise - taxable;
  if (supply === 'inter_state') return { taxable, cgst: 0, sgst: 0, igst: tax, total: totalPaise, supply };
  const cgst = Math.floor(tax / 2);
  return { taxable, cgst, sgst: tax - cgst, igst: 0, total: totalPaise, supply };
}

/** Called inside the payment transaction, once the money is in. Returns the new invoice number. */
export async function issueInvoice(c: PoolClient, order: { id: string; brand_id: string; kind: string; plan_id: string | null; amount_paise: string | number }, now = new Date()): Promise<string> {
  const rate = await getSetting<number>(c, 'gst_rate_pct', 18);
  const prefix = await getSetting<string>(c, 'invoice_prefix', 'RJ');
  const seller = {
    name: await getSetting<string>(c, 'platform_legal_name', ''),
    gstin: await getSetting<string>(c, 'platform_gstin', ''),
    stateCode: await getSetting<string>(c, 'platform_state_code', ''),
    address: await getSetting<string>(c, 'platform_address', ''),
  };
  const b = (await c.query(
    `select u.display_name, u.email, bp.business_name, bp.gstin, bp.address from users u left join brand_profiles bp on bp.user_id = u.id where u.id = $1`, [order.brand_id])).rows[0];
  const gstin = b?.gstin && GSTIN.test(String(b.gstin).toUpperCase()) ? String(b.gstin).toUpperCase() : null;
  // A buyer with a GSTIN is taxed by the state in it. A buyer without one is treated as in the seller's state.
  const buyerState = gstin ? gstin.slice(0, 2) : seller.stateCode;
  const supply = buyerState === seller.stateCode ? 'intra_state' : 'inter_state';
  const buyer = { name: b?.business_name ?? b?.display_name ?? '', gstin, stateCode: buyerState, address: b?.address ?? null, email: b?.email ?? null };

  let description = 'Wallet top-up (prepaid credit)';
  if (order.plan_id) {
    const p = (await c.query('select name, validity_months from plans where id = $1', [order.plan_id])).rows[0];
    if (p) description = order.kind === 'upgrade' ? `Upgrade to ${p.name} plan` : `${p.name} plan, ${p.validity_months} months`;
  }
  const t = splitGst(Number(order.amount_paise), rate, supply);
  const fy = financialYear(now);
  const n = (await c.query(
    `insert into invoice_counters (fy, last) values ($1, 1) on conflict (fy) do update set last = invoice_counters.last + 1 returning last`, [fy])).rows[0].last as number;
  const invoiceNo = `${prefix}/${fy}/${String(n).padStart(6, '0')}`;
  await c.query(
    `insert into invoices (invoice_no, payment_order_id, brand_id, issued_at, description, gst_rate_pct, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, supply_type, seller, buyer)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [invoiceNo, order.id, order.brand_id, now, description, rate, t.taxable, t.cgst, t.sgst, t.igst, t.total, supply, JSON.stringify(seller), JSON.stringify(buyer)]);
  return invoiceNo;
}

const cols = `id, invoice_no as "invoiceNo", issued_at as "issuedAt", description, hsn_sac as "hsnSac", gst_rate_pct::float as "gstRatePct",
  taxable_paise::bigint::text as "taxablePaise", cgst_paise::text as "cgstPaise", sgst_paise::text as "sgstPaise", igst_paise::text as "igstPaise",
  total_paise::text as "totalPaise", supply_type as "supplyType", seller, buyer`;

export async function brandInvoices(pool: Pool, brand: SessionUser) {
  return (await pool.query(`select ${cols} from invoices where brand_id = $1 order by issued_at desc limit 200`, [brand.id])).rows;
}

export async function getInvoice(pool: Pool, user: SessionUser, id: string) {
  const r = (await pool.query(`select ${cols}, brand_id as "brandId" from invoices where id = $1`, [id])).rows[0];
  if (!r) throw notFound('invoice');
  if (user.role !== 'admin' && r.brandId !== user.id) throw forbidden();
  return r;
}

export async function adminInvoicesCsv(pool: Pool, admin: SessionUser, fromIso: string, toIso: string): Promise<string> {
  if (admin.role !== 'admin') throw forbidden();
  const rows = (await pool.query(
    `select invoice_no, issued_at, buyer->>'name' as buyer, buyer->>'gstin' as gstin, buyer->>'stateCode' as state, supply_type, gst_rate_pct,
            taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise
       from invoices where issued_at >= $1 and issued_at < $2 order by invoice_no`, [fromIso, toIso])).rows;
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const money = (p: unknown) => (Number(p) / 100).toFixed(2);
  const head = 'Invoice no,Date,Buyer,Buyer GSTIN,State code,Supply,GST %,Taxable,CGST,SGST,IGST,Total';
  return [head, ...rows.map((r) => [r.invoice_no, new Date(r.issued_at).toISOString().slice(0, 10), q(r.buyer), r.gstin ?? '', r.state, r.supply_type, r.gst_rate_pct,
    money(r.taxable_paise), money(r.cgst_paise), money(r.sgst_paise), money(r.igst_paise), money(r.total_paise)].join(','))].join('\n');
}
