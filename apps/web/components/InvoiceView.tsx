'use client';
import { inr } from '@/lib/format';
import { LogoMark } from './Logo';

export interface Invoice {
  id: string; invoiceNo: string; issuedAt: string; description: string; hsnSac: string; gstRatePct: number;
  taxablePaise: string; cgstPaise: string; sgstPaise: string; igstPaise: string; totalPaise: string; supplyType: 'intra_state' | 'inter_state';
  seller: { name: string; gstin: string; stateCode: string; address: string };
  buyer: { name: string; gstin: string | null; stateCode: string; address: string | null; email: string | null };
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = (n: number) => (n < 20 ? ONES[n]! : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const three = (n: number) => [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : '', n % 100 ? two(n % 100) : ''].filter(Boolean).join(' ');
/** Whole rupees in Indian words: 4,999 -> "Four Thousand Nine Hundred Ninety Nine". */
export function inWords(rupees: number): string {
  if (rupees === 0) return 'Zero';
  const parts: string[] = [];
  const cr = Math.floor(rupees / 1e7), la = Math.floor((rupees % 1e7) / 1e5), th = Math.floor((rupees % 1e5) / 1e3), rest = rupees % 1e3;
  if (cr) parts.push(`${inWords(cr)} Crore`);
  if (la) parts.push(`${two(la)} Lakh`);
  if (th) parts.push(`${two(th)} Thousand`);
  if (rest) parts.push(three(rest));
  return parts.join(' ');
}
const amountWords = (paise: number) => {
  const r = Math.floor(paise / 100), p = paise % 100;
  return `Rupees ${inWords(r)}${p ? ` and ${two(p)} Paise` : ''} only`;
};
const when = (d: string) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' });

/** A tax invoice laid out to print on A4. Money is shown to the paisa and always adds up to the total. */
export function InvoiceView({ i }: { i: Invoice }) {
  const half = i.gstRatePct / 2;
  const rows: [string, string][] = i.supplyType === 'intra_state'
    ? [[`CGST at ${half}%`, i.cgstPaise], [`SGST at ${half}%`, i.sgstPaise]] : [[`IGST at ${i.gstRatePct}%`, i.igstPaise]];
  const total = Number(i.totalPaise);
  return (
    <article className="inv" aria-label={`Invoice ${i.invoiceNo}`}>
      <header className="inv-head">
        <div className="inv-brand"><LogoMark size={40} /><span><b>CreatorPayin</b><small>{i.seller.name || 'Company name not set'}</small></span></div>
        <div className="inv-title"><h2>Tax invoice</h2><span className="inv-paid">Paid</span></div>
      </header>
      <div className="inv-meta">
        <div><small>Invoice number</small><b>{i.invoiceNo}</b></div>
        <div><small>Date</small><b>{when(i.issuedAt)}</b></div>
        <div><small>Supply</small><b>{i.supplyType === 'intra_state' ? 'Within the state' : 'Between states'}</b></div>
        <div><small>Amount</small><b>{inr(total)}</b></div>
      </div>
      <div className="inv-parties">
        <section><small>From</small><b>{i.seller.name || 'Company name not set'}</b><span>{i.seller.address}</span><span>GSTIN {i.seller.gstin || 'not set'}</span></section>
        <section><small>Billed to</small><b>{i.buyer.name}</b>{i.buyer.address && <span>{i.buyer.address}</span>}<span>{i.buyer.gstin ? `GSTIN ${i.buyer.gstin}` : 'GSTIN not provided'}</span>{i.buyer.email && <span>{i.buyer.email}</span>}</section>
      </div>
      <table className="inv-table">
        <thead><tr><th>Description</th><th>HSN/SAC</th><th className="r">Taxable value</th></tr></thead>
        <tbody><tr><td><b>{i.description}</b><small>Prepaid wallet credit for promotion campaigns</small></td><td>{i.hsnSac}</td><td className="r">{inr(Number(i.taxablePaise))}</td></tr></tbody>
      </table>
      <div className="inv-bottom">
        <p className="inv-words"><small>Amount in words</small>{amountWords(total)}</p>
        <div className="inv-tot">
          <div><span>Taxable value</span><span>{inr(Number(i.taxablePaise))}</span></div>
          {rows.map(([l, v]) => <div key={l}><span>{l}</span><span>{inr(Number(v))}</span></div>)}
          <div className="inv-grand"><span>Total paid</span><span>{inr(total)}</span></div>
        </div>
      </div>
      <footer className="inv-foot">The amount paid includes GST, and the full amount was added to your CreatorPayin wallet as credit. This is a computer-generated invoice and needs no signature.</footer>
    </article>
  );
}
