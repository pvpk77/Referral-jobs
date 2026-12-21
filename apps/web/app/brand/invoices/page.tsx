'use client';
import Link from 'next/link';
import { dateTime, inr } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Async, Card, Empty, Page, Stat } from '@/components/ui';

interface Row { id: string; invoiceNo: string; issuedAt: string; description: string; totalPaise: string }

export default function Invoices() {
  const l = useApi<Row[]>('/brand/invoices');
  return (
    <Page title="Invoices" icon="receipt" tone="brand">
      <Async state={l}>{(rows) => rows.length === 0
        ? <Empty art="empty-tasks" title="No invoices yet" hint="Your first invoice appears here as soon as you buy a plan or top up your wallet." />
        : <><div className="grid g3"><Stat label="Invoices" value={rows.length} icon="receipt" tone="brand" /><Stat label="Total paid" value={inr(rows.reduce((t, r) => t + Number(r.totalPaise), 0))} icon="wallet" /><Stat label="Latest" value={dateTime(rows[0]!.issuedAt).split(',')[0]} icon="clock" /></div><Card className="pad0"><div className="tw"><table className="tbl">
            <thead><tr><th>Invoice</th><th>Date</th><th>For</th><th className="right">Amount</th><th /></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}><td className="strong">{r.invoiceNo}</td><td>{dateTime(r.issuedAt)}</td><td>{r.description}</td><td className="right">{inr(Number(r.totalPaise))}</td>
                <td className="right"><Link className="btn sm sec" href={`/brand/invoices/${r.id}`}>Open</Link></td></tr>))}</tbody>
          </table></div></Card></>}</Async>
    </Page>
  );
}
