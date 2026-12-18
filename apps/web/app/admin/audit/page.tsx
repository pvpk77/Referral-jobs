'use client';
import { dateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Async, Card, Empty, Page } from '@/components/ui';

interface A { id: number; action: string; entity: string; entityId: string | null; reason: string | null; at: string; actor: string | null }

export default function Audit() {
  const a = useApi<A[]>('/admin/audit');
  return (
    <Page title="Audit log" sub="Who did what, and why. This record cannot be edited.">
      <Card className="pad0"><Async state={a}>{(rows) => rows.length === 0 ? <Empty title="Nothing recorded yet" /> : (
        <div className="tw"><table className="tbl"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>On</th><th>Reason</th></tr></thead><tbody>{rows.map((r) => (
          <tr key={r.id}><td className="nowrap">{dateTime(r.at)}</td><td>{r.actor ?? 'System'}</td><td className="strong">{r.action}</td><td className="mut">{r.entity}{r.entityId ? ` ${r.entityId.slice(0, 8)}` : ''}</td><td>{r.reason ?? '—'}</td></tr>))}</tbody></table></div>)}</Async></Card>
    </Page>
  );
}
