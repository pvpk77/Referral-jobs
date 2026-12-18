'use client';
import { dateTime, inr } from '@/lib/format';

export interface Invoice {
  id: string; invoiceNo: string; issuedAt: string; description: string; hsnSac: string; gstRatePct: number;
  taxablePaise: string; cgstPaise: string; sgstPaise: string; igstPaise: string; totalPaise: string; supplyType: 'intra_state' | 'inter_state';
  seller: { name: string; gstin: string; stateCode: string; address: string };
  buyer: { name: string; gstin: string | null; stateCode: string; address: string | null; email: string | null };
}

/** A tax invoice laid out to print on A4. Money is shown to the paisa and always adds up to the total. */
export function InvoiceView({ i }: { i: Invoice }) {
  const half = i.gstRatePct / 2;
  const rows: [string, string][] = i.supplyType === 'intra_state'
    ? [[`CGST @ ${half}%`, i.cgstPaise], [`SGST @ ${half}%`, i.sgstPaise]] : [[`IGST @ ${i.gstRatePct}%`, i.igstPaise]];
  return (
    <article className="card invoice" aria-label={`Invoice ${i.invoiceNo}`}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div><h2 style={{ margin: 0 }}>Tax invoice</h2><div className="mut">{i.invoiceNo}</div></div>
        <div className="sp" />
        <div className="right"><div className="mut">Date</div><b>{dateTime(i.issuedAt)}</b></div>
      </div>
      <div className="grid g2" style={{ margin: '20px 0' }}>
        <div><small className="mut">From</small><div><b>{i.seller.name}</b></div><div>{i.seller.address}</div><div>GSTIN {i.seller.gstin}</div></div>
        <div><small className="mut">Billed to</small><div><b>{i.buyer.name}</b></div>{i.buyer.address && <div>{i.buyer.address}</div>}
          <div>{i.buyer.gstin ? `GSTIN ${i.buyer.gstin}` : 'GSTIN not provided'}</div></div>
      </div>
      <div className="tw"><table className="tbl">
        <thead><tr><th>Description</th><th>HSN/SAC</th><th className="right">Taxable value</th></tr></thead>
        <tbody><tr><td className="strong">{i.description}</td><td>{i.hsnSac}</td><td className="right">{inr(Number(i.taxablePaise))}</td></tr></tbody>
      </table></div>
      <div className="col" style={{ marginLeft: 'auto', width: 'min(100%, 320px)', marginTop: 12 }}>
        <div className="row"><span>Taxable value</span><div className="sp" /><span>{inr(Number(i.taxablePaise))}</span></div>
        {rows.map(([l, v]) => <div className="row" key={l}><span>{l}</span><div className="sp" /><span>{inr(Number(v))}</span></div>)}
        <div className="row" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}><b>Total</b><div className="sp" /><b>{inr(Number(i.totalPaise))}</b></div>
      </div>
      <p className="mut" style={{ marginTop: 20, fontSize: 12 }}>Amount paid includes GST. The full amount was added to your wallet as credit. This is a computer-generated invoice.</p>
    </article>
  );
}
