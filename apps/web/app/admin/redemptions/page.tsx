'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ago, dateTime, inr } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Avatar, Empty, Icon, Page, Pill } from '@/components/ui';
import { Pipeline, type Stage } from '@/components/work';

type PD = null | { method: 'upi'; upiId: string } | { method: 'bank'; accountName: string; accountNumber: string; ifsc: string; bankName?: string };
interface Red { id: string; userId: string; name: string; contact: string; avatarUrl: string | null; role: 'creator' | 'brand'; amountPaise: number; status: string; requestedAt: string; reference: string | null; reason: string | null; paidAt: string | null; payout: PD }
type Kind = 'approve' | 'reject' | 'paid' | 'failed';
const STAGES: [string, string, Stage['tone']][] = [['open', 'To decide', 'warn'], ['approved', 'To pay', 'money'], ['paid', 'Paid', 'ok'], ['failed', 'Failed', 'bad'], ['rejected', 'Rejected', 'bad']];

function PayTo({ p }: { p: PD }) {
  if (!p) return <div className="pay-to"><span className="mth none">NONE</span><span>No payout details saved</span></div>;
  return p.method === 'upi'
    ? <div className="pay-to"><span className="mth upi">UPI</span><span>{p.upiId}</span></div>
    : <div className="pay-to"><span className="mth bank">BANK</span><span>{p.accountName}, {p.accountNumber}, {p.ifsc}{p.bankName ? `, ${p.bankName}` : ''}</span></div>;
}

function PayCard({ r, onDone }: { r: Red; onDone: () => void }) {
  const [act, setAct] = useState<Kind | null>(null); const [text, setText] = useState('');
  const { run, busy } = useAction();
  const go = async (kind: Kind) => {
    const ok = await run(() => kind === 'approve' ? api(`/admin/redemptions/${r.id}/decision`, { body: { decision: 'approve' } })
      : kind === 'paid' ? api(`/admin/redemptions/${r.id}/paid`, { body: { reference: text } })
      : kind === 'failed' ? api(`/admin/redemptions/${r.id}/failed`, { body: { reason: text } })
      : api(`/admin/redemptions/${r.id}/decision`, { body: { decision: 'reject', reason: text } }),
    kind === 'approve' ? 'Approved. It is now in To pay.' : kind === 'paid' ? 'Marked as paid' : kind === 'reject' ? 'Rejected. The money is back in their wallet.' : 'Marked as failed. The money is back in their wallet.');
    if (ok) { setAct(null); setText(''); onDone(); }
  };
  const needsText = act === 'paid' || act === 'failed' || act === 'reject';
  return (
    <div className={`pay ${r.role}`}>
      <div className="pay-top">
        <Link href={`/admin/${r.role === 'brand' ? 'brands' : 'creators'}?p=${r.userId}`}><Avatar role={r.role} name={r.name} size={46} src={r.avatarUrl} /></Link>
        <div className="pay-id"><b>{r.name}</b><small>{r.role === 'brand' ? `Refund to ${r.contact}` : 'Creator payout'}, asked {ago(r.requestedAt)}</small></div>
        <div className="pay-amt">{inr(r.amountPaise)}</div>
      </div>
      <PayTo p={r.payout} />
      {(r.reference || r.reason || r.paidAt) && (
        <div className="pay-note">{r.reference ? <><Icon n="receipt" />Reference <b>{r.reference}</b>{r.paidAt ? `, paid ${dateTime(r.paidAt)}` : ''}</> : <><Icon n="flag" />{r.reason}</>}</div>)}
      {(r.status === 'open' || r.status === 'approved') && (
        <div className="pay-act">
          {needsText ? <>
            <input className="in grow" autoFocus placeholder={act === 'paid' ? 'Bank or UPI reference, e.g. UTR…' : 'Reason they will see'} aria-label={act === 'paid' ? 'Reference' : 'Reason'} value={text} onChange={(e) => setText(e.target.value)} />
            <button className={act === 'paid' ? 'btn' : 'btn danger'} disabled={busy || !text.trim()} onClick={() => go(act!)}>{act === 'paid' ? 'Mark paid' : act === 'failed' ? 'Mark failed' : 'Reject'}</button>
            <button className="linkbtn" onClick={() => { setAct(null); setText(''); }}>Cancel</button>
          </> : act === 'approve' ? <>
            <span className="grow" style={{ fontSize: 14 }}>Approve {inr(r.amountPaise)} to {r.name}?</span>
            <button className="btn" disabled={busy} onClick={() => go('approve')}><Icon n="check" />Yes, approve</button>
            <button className="linkbtn" onClick={() => setAct(null)}>Cancel</button>
          </> : r.status === 'open' ? <>
            <button className="btn" disabled={!r.payout} onClick={() => setAct('approve')}><Icon n="check" />Approve</button>
            <button className="btn sec dangertext" onClick={() => setAct('reject')}>Reject</button>
          </> : <>
            <button className="btn" onClick={() => setAct('paid')}><Icon n="bank" />Mark paid</button>
            <button className="btn sec dangertext" onClick={() => setAct('failed')}>Transfer failed</button>
          </>}
        </div>)}
      {r.status !== 'open' && r.status !== 'approved' && <div><Pill s={r.status} /></div>}
    </div>
  );
}

export default function Redemptions() {
  const lists = { open: useApi<Red[]>('/admin/redemptions?status=open'), approved: useApi<Red[]>('/admin/redemptions?status=approved'), paid: useApi<Red[]>('/admin/redemptions?status=paid'), failed: useApi<Red[]>('/admin/redemptions?status=failed'), rejected: useApi<Red[]>('/admin/redemptions?status=rejected') };
  const want = useSearchParams().get('stage');
  const [stage, setStage] = useState<keyof typeof lists>(want && want in lists ? (want as keyof typeof lists) : 'open');
  const [who, setWho] = useState<'all' | 'creator' | 'brand'>('all');
  const total = (rs: Red[] | null) => (rs ? rs.reduce((a, r) => a + r.amountPaise, 0) : 0);
  const stages: Stage[] = STAGES.map(([k, l, tone]) => { const d = lists[k as keyof typeof lists].data; return { key: k, label: l, count: d ? d.length : null, sub: d ? inr(total(d)) : undefined, tone }; });
  const all = lists[stage].data ?? [];
  const rows = all.filter((r) => who === 'all' || r.role === who);
  const reload = () => Object.values(lists).forEach((l) => l.reload());
  const n = (r: 'creator' | 'brand') => all.filter((x) => x.role === r).length;
  return (
    <Page title="Payouts and refunds" icon="bank" tone="money">
      <Pipeline label="Payout stages" stages={stages} value={stage} onChange={(k) => setStage(k as keyof typeof lists)} />
      {stage === 'approved' && rows.length > 0 && (
        <div className="topay">
          <div className="col" style={{ gap: 2 }}><b>{inr(total(rows))}</b><span>to send to {rows.length} {rows.length === 1 ? 'person' : 'people'}. Pay them from your bank, then mark each one paid with its reference.</span></div>
          <a className="btn gold" href="/api/admin/payouts/batch.csv"><Icon n="download" />Bank batch file (CSV)</a>
        </div>)}
      <div className="wtools">
        <div className="stchips" role="group" aria-label="Who">
          {(['all', 'creator', 'brand'] as const).map((r) => <button key={r} className={`stc sm${who === r ? ' on' : ''}`} aria-pressed={who === r} onClick={() => setWho(r)}>{r === 'all' ? 'Everyone' : r === 'creator' ? <><Icon n="person" />Creator payouts</> : <><Icon n="building" />Brand refunds</>}{r !== 'all' && <span>{n(r)}</span>}</button>)}
        </div>
      </div>
      {lists[stage].data && rows.length === 0
        ? <div className="pempty"><Empty title={stage === 'open' ? 'Nothing to decide' : stage === 'approved' ? 'Nothing to pay' : 'Nothing here'} hint={stage === 'open' ? 'Requests come in on the 24th and 25th.' : undefined} /></div>
        : <div className="paylist">{rows.map((r) => <PayCard key={r.id} r={r} onDone={reload} />)}</div>}
    </Page>
  );
}
