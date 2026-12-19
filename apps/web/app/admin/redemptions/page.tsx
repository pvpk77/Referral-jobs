'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { dateTime, inr } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Avatar, Card, Empty, Field, Icon, Modal, Page, Pill, RoleBadge, SubTabs } from '@/components/ui';

interface Red { id: string; name: string; role: 'creator' | 'brand'; amountPaise: number; status: string; requestedAt: string; payout: null | { method: 'upi'; upiId: string } | { method: 'bank'; accountName: string; accountNumber: string; ifsc: string } }
type Act = { r: Red; kind: 'reject' | 'paid' | 'failed' } | null;

export default function Redemptions() {
  const kp = useSearchParams().get('kind');
  const kind = kp === 'creator' || kp === 'brand' ? kp : 'all';
  const [status, setStatus] = useState('open');
  const list = useApi<Red[]>(`/admin/redemptions?status=${status}`);
  const [act, setAct] = useState<Act>(null);
  const [text, setText] = useState('');
  const { run, busy } = useAction();
  const done = () => { setAct(null); setText(''); list.reload(); };
  return (
    <Page title={kind === 'brand' ? 'Brand refunds' : kind === 'creator' ? 'Creator payouts' : 'Payouts and refunds'} icon="bank" tone={kind === 'all' ? 'money' : kind}
      sub={kind === 'brand' ? 'Brands ask for unused wallet credit back on the 24th and 25th. Approve, send the money, then record the reference.' : kind === 'creator' ? 'Creators ask for their earnings on the 24th and 25th. Approve, send the money, then record the reference.' : 'Creators ask for earnings and brands ask for refunds on the 24th and 25th. Approve, send the money, then record the reference.'}
      actions={<a className="btn sec" href="/api/admin/payouts/batch.csv"><Icon n="list" />Download bank batch (approved)</a>}>
      <SubTabs label="Who is asking" items={[
        { href: '/admin/redemptions?kind=all', label: 'Everyone', icon: 'users', on: kind === 'all' },
        { href: '/admin/redemptions?kind=creator', label: 'Creator payouts', tone: 'creator', icon: 'person', on: kind === 'creator' },
        { href: '/admin/redemptions?kind=brand', label: 'Brand refunds', tone: 'brand', icon: 'building', on: kind === 'brand' },
      ]} />
      <div className="seg">{[['open', 'To decide'], ['approved', 'Approved, to pay'], ['paid', 'Paid'], ['failed', 'Failed'], ['rejected', 'Rejected']].map(([k, l]) => <button key={k} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{l}</button>)}</div>
      <Card className="pad0"><Async state={list}>{(rows) => rows.filter((r) => kind === 'all' || r.role === kind).length === 0 ? <Empty title="Nothing in this list" hint="Payout and refund requests show up here once creators and brands send them." /> : (
        <div className="tw"><table className="tbl"><thead><tr><th>Who</th><th>Amount</th><th>Pay to</th><th>Requested</th><th>Status</th><th /></tr></thead><tbody>{rows.filter((r) => kind === 'all' || r.role === kind).map((r) => (
          <tr key={r.id}><td><div className="ctab"><Avatar role={r.role} name={r.name} size={38} /><div><b>{r.name}</b><div><RoleBadge role={r.role} /></div></div></div></td><td className="strong">{inr(r.amountPaise)}</td>
            <td>{r.payout ? (r.payout.method === 'upi' ? `UPI ${r.payout.upiId}` : `${r.payout.accountName} · ${r.payout.accountNumber} · ${r.payout.ifsc}`) : '—'}</td>
            <td>{dateTime(r.requestedAt)}</td><td><Pill s={r.status} /></td>
            <td className="right nowrap">
              {r.status === 'open' && <><button className="btn sm" disabled={busy} onClick={() => run(() => api(`/admin/redemptions/${r.id}/decision`, { body: { decision: 'approve' } }), 'Approved').then(list.reload)}>Approve</button> <button className="btn sm danger" onClick={() => setAct({ r, kind: 'reject' })}>Reject</button></>}
              {r.status === 'approved' && <><button className="btn sm" onClick={() => setAct({ r, kind: 'paid' })}>Mark paid</button> <button className="btn sm danger" onClick={() => setAct({ r, kind: 'failed' })}>Transfer failed</button></>}
            </td></tr>))}</tbody></table></div>)}</Async></Card>
      {act && (
        <Modal title={act.kind === 'paid' ? `Record payment to ${act.r.name}` : act.kind === 'reject' ? `Reject request from ${act.r.name}` : `Transfer to ${act.r.name} failed`} onClose={() => setAct(null)}>
          <Field label={act.kind === 'paid' ? 'Bank or UPI transaction reference' : 'Reason'} hint={act.kind === 'paid' ? `Amount ${inr(act.r.amountPaise)}` : act.kind === 'failed' ? 'The money goes back to their wallet and they can ask again.' : 'Shown to the person. The money goes back to their wallet.'}>
            <input className="in" value={text} onChange={(e) => setText(e.target.value)} /></Field>
          <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setAct(null)}>Cancel</button>
            <button className="btn" disabled={busy || !text.trim()} onClick={async () => {
              const { r, kind } = act;
              const ok = await run(() => kind === 'paid' ? api(`/admin/redemptions/${r.id}/paid`, { body: { reference: text } })
                : kind === 'failed' ? api(`/admin/redemptions/${r.id}/failed`, { body: { reason: text } })
                : api(`/admin/redemptions/${r.id}/decision`, { body: { decision: 'reject', reason: text } }), kind === 'paid' ? 'Marked as paid' : 'Done');
              if (ok) done();
            }}>Confirm</button></div>
        </Modal>)}
    </Page>
  );
}
