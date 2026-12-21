'use client';
import Link from 'next/link';
import { inr } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Async, Empty, Icon, Ico3, Page } from '@/components/ui';
import { istDate } from '@/components/live';

interface Row { id: string; invoiceNo: string; issuedAt: string; description: string; totalPaise: string }

/** Indian financial year, April to March: "2026-27". */
const fyOf = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 5.5 * 3_600_000);
  const y = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
};

export default function Invoices() {
  const l = useApi<Row[]>('/brand/invoices');
  return (
    <Page title="Invoices" icon="receipt" tone="brand">
      <div className="dxp">
        <Async state={l} sk="list">{(rows) => {
          if (rows.length === 0) return <div className="dx-card"><Empty art="empty-tasks" title="No invoices yet" hint="Your first invoice appears here as soon as you buy a plan or top up your wallet." action={<Link className="btn" href="/brand/plans">See plans</Link>} /></div>;
          const total = rows.reduce((t, r) => t + Number(r.totalPaise), 0);
          const years: [string, Row[]][] = [];
          for (const r of rows) { const k = fyOf(r.issuedAt); const g = years.find((y) => y[0] === k); if (g) g[1].push(r); else years.push([k, [r]]); }
          return (
            <>
              <section className="dx-pulse iv-hero">
                <div className="iv-top">
                  <div><span className="dp-l">Paid to CreatorPayin, all time</span><div className="dp-big">{inr(total)}</div>
                    <span className="dp-s">{rows.length} {rows.length === 1 ? 'invoice' : 'invoices'}. Each one is a GST tax invoice you can download.</span></div>
                  <Ico3 n="ico-invoice" size={96} />
                </div>
                <div className="dp-wallet iv-years">{years.slice(0, 3).map(([fy, rs]) => (
                  <div key={fy}><small>Financial year {fy}</small><b>{inr(rs.reduce((t, r) => t + Number(r.totalPaise), 0))}</b></div>))}
                  <Link href="/brand/profile" className="dp-go">GST details<Icon n="chev" /></Link>
                </div>
              </section>
              {years.map(([fy, rs]) => (
                <section key={fy} className="dx-card iv-list">
                  <div className="iv-h"><h3>Financial year {fy}</h3><span>{rs.length} {rs.length === 1 ? 'invoice' : 'invoices'}, {inr(rs.reduce((t, r) => t + Number(r.totalPaise), 0))}</span></div>
                  {rs.map((r) => (
                    <Link key={r.id} href={`/brand/invoices/${r.id}`} className="iv-r">
                      <span className="iv-ic"><Icon n="receipt" /></span>
                      <span className="iv-t"><b>{r.description}</b><small>{r.invoiceNo}</small></span>
                      <span className="iv-d">{istDate(r.issuedAt, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                      <span className="iv-a">{inr(Number(r.totalPaise))}</span>
                      <span className="iv-go"><Icon n="chev" /></span>
                    </Link>))}
                </section>))}
              <div className="dx-card dx-quiet art"><Ico3 n="ico-tax" size={52} /><span>Invoices carry the GSTIN and billing address in your business profile. GST is added as CGST and SGST, or IGST for other states.</span><Link className="btn sec sm" href="/brand/profile">Check details</Link></div>
            </>);
        }}</Async>
      </div>
    </Page>
  );
}
