'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ago, inr } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Empty, Field, Icon, Modal, Page, Pill, RoleBadge } from '@/components/ui';
import { Confirm, PersonLink } from '@/components/adminbits';

type PD = null | { method: 'upi'; upiId: string } | { method: 'bank'; accountName: string; accountNumber: string; ifsc: string };
interface Red { id: string; userId: string; name: string; role: 'creator' | 'brand'; amountPaise: number; status: string; requestedAt: string; reference: string | null; reason: string | null; paidAt: string | null; payout: PD }
type Act = { r: Red; kind: 'approve' | 'reject' | 'paid' | 'failed' } | null;
const TABS: [string, string][] = [['open', 'To decide'], ['approved', 'To pay'], ['paid', 'Paid'], ['failed', 'Failed'], ['rejected', 'Rejected']];
const dest = (p: PD) => !p ? 'No details saved' : p.method === 'upi' ? `UPI ${p.upiId}` : `${p.accountName}, ${p.accountNumber}, ${p.ifsc}`;

export default function Redemptions() {
  const [status, setStatus] = useState('open');
  const [who, setWho] = useState<'all' | 'creator' | 'brand'>('all');
  const list = useApi<Red[]>(`/admin/redemptions?status=${status}`);
  const [act, setAct] = useState<Act>(null);
  const [text, setText] = useState('');
  const { run, busy } = useAction();
  const close = () => { setAct(null); setText(''); };
  const submit = async () => {
    if (!act) return;
    const { r, kind } = act;
    const ok = await run(() => kind === 'approve' ? api(`/admin/redemptions/${r.id}/decision`, { body: { decision: 'approve' } })
      : kind === 'paid' ? api(`/admin/redemptions/${r.id}/paid`, { body: { reference: text } })
      : kind === 'failed' ? api(`/admin/redemptions/${r.id}/failed`, { body: { reason: text } })
      : api(`/admin/redemptions/${r.id}/decision`, { body: { decision: 'reject', reason: text } }),
      kind === 'approve' ? 'Approved' : kind === 'paid' ? 'Marked as paid' : kind === 'reject' ? 'Rejected' : 'Marked as failed');
    if (ok) { close(); list.reload(); }
  };
  return (
    <Page title="Payouts and refunds" icon="bank" tone="money" actions={<a className="btn sec" href="/api/admin/payouts/batch.csv"><Icon n="list" />Bank batch (CSV)</a>}>
      <div className="filters">
        <div className="seg">{TABS.map(([k, l]) => <button key={k} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{l}</button>)}</div>
        <select className="in sel" value={who} onChange={(e) => setWho(e.target.value as typeof who)} aria-label="Show">
          <option value="all">Creators and brands</option><option value="creator">Creators only</option><option value="brand">Brands only</option>
        </select>
      </div>
      <Async state={list}>{(all) => {
        const rows = all.filter((r) => who === 'all' || r.role === who);
        const total = rows.reduce((s, r) => s + r.amountPaise, 0);
        return rows.length === 0 ? <Card><Empty title="Nothing here" /></Card> : (
          <>
            <div className="row" style={{ gap: 8 }}><b>{rows.length} {rows.length === 1 ? 'request' : 'requests'}</b><span className="mut">totalling</span><b>{inr(total)}</b></div>
            <Card className="pad0"><div className="tw"><table className="tbl">
              <thead><tr><th>Who</th><th>Amount</th><th>Pay to</th><th>Requested</th><th>Status</th><th /></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.id}>
                  <td><PersonLink id={r.userId} role={r.role} name={r.name} size={36} sub={r.role === 'brand' ? 'Refund' : 'Payout'} /></td>
                  <td className="strong">{inr(r.amountPaise)}</td>
                  <td>{dest(r.payout)}</td>
                  <td>{ago(r.requestedAt)}</td>
                  <td><Pill s={r.status} />{(r.reference || r.reason) && <small className="mut" style={{ display: 'block' }}>{r.reference ? `Ref ${r.reference}` : r.reason}</small>}</td>
                  <td className="right nowrap">
                    {r.status === 'open' && <><button className="btn sm" onClick={() => setAct({ r, kind: 'approve' })}>Approve</button> <button className="btn sm danger" onClick={() => setAct({ r, kind: 'reject' })}>Reject</button></>}
                    {r.status === 'approved' && <><button className="btn sm" onClick={() => setAct({ r, kind: 'paid' })}>Mark paid</button> <button className="btn sm danger" onClick={() => setAct({ r, kind: 'failed' })}>Failed</button></>}
                  </td>
                </tr>))}</tbody></table></div></Card>
          </>); }}
      </Async>
      {act?.kind === 'approve' && (
        <Confirm title="Approve request" confirm="Approve" busy={busy} onClose={close} onYes={submit}>
          <div className="row" style={{ gap: 10 }}><RoleBadge role={act.r.role} /><b>{act.r.name}</b></div>
          <div className="kv2"><div><small>Amount</small><b>{inr(act.r.amountPaise)}</b></div><div><small>Pay to</small><b>{dest(act.r.payout)}</b></div></div>
        </Confirm>)}
      {act && act.kind !== 'approve' && (
        <Modal title={act.kind === 'paid' ? `Record payment to ${act.r.name}` : act.kind === 'reject' ? `Reject request from ${act.r.name}` : `Transfer to ${act.r.name} failed`} onClose={close}>
          <Field label={act.kind === 'paid' ? 'Bank or UPI reference' : 'Reason'} hint={act.kind === 'paid' ? `${inr(act.r.amountPaise)} to ${dest(act.r.payout)}` : 'The money goes back to their wallet.'}>
            <input className="in" autoFocus value={text} onChange={(e) => setText(e.target.value)} /></Field>
          <div className="row"><div className="sp" /><button className="btn sec" onClick={close}>Cancel</button>
            <button className={act.kind === 'paid' ? 'btn' : 'btn danger'} disabled={busy || !text.trim()} onClick={submit}>{act.kind === 'paid' ? 'Mark paid' : act.kind === 'reject' ? 'Reject' : 'Mark failed'}</button></div>
        </Modal>)}
    </Page>
  );
}
