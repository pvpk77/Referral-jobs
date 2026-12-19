'use client';
import Link from 'next/link';
import { dateTime, inr } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Async, Card, Empty, Page } from '@/components/ui';

interface Row { id: string; invoiceNo: string; issuedAt: string; description: string; totalPaise: string }

export default function Invoices() {
  const l = useApi<Row[]>('/brand/invoices');
  return (
    <Page title="Invoices" icon="receipt" tone="brand" sub="A tax invoice for every payment you make. Open one to print or save as PDF.">
      <Async state={l}>{(rows) => rows.length === 0
        ? <Empty title="No invoices yet" hint="Your first invoice appears here as soon as you buy a plan or top up your wallet." />
        : <Card className="pad0"><div className="tw"><table className="tbl">
            <thead><tr><th>Invoice</th><th>Date</th><th>For</th><th className="right">Amount</th><th /></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}><td className="strong">{r.invoiceNo}</td><td>{dateTime(r.issuedAt)}</td><td>{r.description}</td><td className="right">{inr(Number(r.totalPaise))}</td>
                <td className="right"><Link className="btn sm sec" href={`/brand/invoices/${r.id}`}>Open</Link></td></tr>))}</tbody>
          </table></div></Card>}</Async>
    </Page>
  );
}
