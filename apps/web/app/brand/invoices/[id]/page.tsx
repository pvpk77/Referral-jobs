'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useApi } from '@/lib/hooks';
import { Async, Page } from '@/components/ui';
import { InvoiceView, type Invoice } from '@/components/InvoiceView';

export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const inv = useApi<Invoice>(`/invoices/${id}`);
  return (
    <Page title="Invoice" sub="Print this page or choose Save as PDF in the print window."
      actions={<div className="row noprint"><Link className="btn sec" href="/brand/invoices">All invoices</Link><button className="btn" onClick={() => window.print()}>Print or save PDF</button></div>}>
      <Async state={inv} sk="detail">{(i) => <InvoiceView i={i} />}</Async>
    </Page>
  );
}
