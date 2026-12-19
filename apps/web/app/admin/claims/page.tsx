'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { dateTime, inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Avatar, Card, Empty, Field, Modal, Page, Pill, Progress, RoleBadge } from '@/components/ui';

interface Claim { id: string; taskId: string; title: string; creator: string; systemCreated: boolean; deliveredViews: number; targetViews: number; requestedAt: string; quote: { deliveryPct: number; rewardPaise: number; chargePaise: number; refundPaise: number; marginPaise: number; belowMinimum: boolean } }
interface Stats { clicks: number; totalViews: number; eligibleViews: number; byDay: { day: string; clicks: number; eligible: number }[]; reasons: Record<string, number> }
const WHY: Record<string, string> = { eligible: 'Counted', duplicate: 'Same person again', bot: 'Automated', geo: 'Outside India', target_met: 'After target', closed: 'After deadline' };

function Traffic({ taskId }: { taskId: string }) {
  const s = useApi<Stats>(`/admin/tasks/${taskId}/stats`);
  return (
    <Async state={s}>{(d) => {
      const max = Math.max(1, ...d.byDay.map((x) => x.clicks));
      const peak = d.byDay.length > 2 && Math.max(...d.byDay.map((x) => x.eligible)) > 0.6 * d.eligibleViews;
      return (
        <div className="col">
          <div className="spark" aria-label="Counted views per day">{d.byDay.map((x) => <i key={x.day} className={x.clicks === max ? 'hot' : ''} title={`${x.day}: ${x.eligible} counted of ${x.clicks}`} style={{ height: `${Math.max(4, (x.clicks / max) * 100)}%` }} />)}</div>
          {peak && <div className="note">More than 60% of counted views came in a single day. Look closer before approving.</div>}
          <div className="row wrap" style={{ gap: 16 }}>{Object.entries(d.reasons).map(([k, n]) => <span key={k}><b>{num(n)}</b> <span className="mut">{WHY[k] ?? k}</span></span>)}</div>
        </div>);
    }}</Async>
  );
}

export default function Claims() {
  const list = useApi<Claim[]>('/admin/claims');
  const [rej, setRej] = useState<Claim | null>(null);
  const [reason, setReason] = useState(''); const [invalid, setInvalid] = useState(false);
  const { run, busy } = useAction();
  return (
    <Page title="Claims to verify" icon="shield" tone="work" sub="Check the traffic, then approve or reject. Approving pays out by delivery: creator reward and brand charge scale with views delivered.">
      <Async state={list}>{(rows) => rows.length === 0 ? <Card><Empty title="No claims waiting" hint="Claims appear here when a creator reaches the target or a task passes its deadline." /></Card> : (
        <div className="col">{rows.map((c) => (
          <Card key={c.id}><div className="col">
            <div className="row wrap"><Avatar role="creator" name={c.creator} size={42} /><div style={{ flex: 1 }}><h2>{c.title}</h2><span className="row" style={{ gap: 8 }}><span className="strong">{c.creator}</span><RoleBadge role="creator" /><span className="mut">requested {dateTime(c.requestedAt)}</span></span></div>{c.systemCreated && <Pill s="Deadline passed" tone="warn" />}</div>
            <div style={{ maxWidth: 420 }}><div className="row" style={{ marginBottom: 6 }}><b>{num(c.deliveredViews)}</b><span className="mut">of {num(c.targetViews)} views</span><div className="sp" /><b>{c.quote.deliveryPct}%</b></div><Progress pct={c.quote.deliveryPct} /></div>
            <Traffic taskId={c.taskId} />
            <div className="grid g4">
              <div><small className="mut">Creator earns</small><div className="strong">{inr(c.quote.rewardPaise)}</div>{c.quote.belowMinimum && <small className="err">Below minimum, zero</small>}</div>
              <div><small className="mut">Brand charged</small><div className="strong">{inr(c.quote.chargePaise)}</div></div>
              <div><small className="mut">Returned to brand</small><div className="strong">{inr(c.quote.refundPaise)}</div></div>
              <div><small className="mut">Platform keeps</small><div className="strong">{inr(c.quote.marginPaise)}</div></div>
            </div>
            <div className="row"><button className="btn" disabled={busy} onClick={() => { if (window.confirm(`Approve? ${c.creator} will be credited ${inr(c.quote.rewardPaise)}.`)) run(() => api(`/admin/claims/${c.id}/decision`, { body: { decision: 'approve' } }), 'Approved and paid into the wallet').then(list.reload); }}>Approve</button>
              <button className="btn danger" onClick={() => { setRej(c); setReason(''); setInvalid(false); }}>Reject</button></div>
          </div></Card>))}</div>)}
      </Async>
      {rej && (
        <Modal title={`Reject claim: ${rej.title}`} onClose={() => setRej(null)}>
          <p>The brand&apos;s full budget goes back to their wallet and the creator earns nothing.</p>
          <Field label="Reason"><textarea className="in" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <label className="row"><input type="checkbox" checked={invalid} onChange={(e) => setInvalid(e.target.checked)} /><span>The traffic was invalid (lowers the creator&apos;s reliability by 15)</span></label>
          <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setRej(null)}>Cancel</button>
            <button className="btn danger" disabled={busy || !reason.trim()} onClick={async () => { if (await run(() => api(`/admin/claims/${rej.id}/decision`, { body: { decision: 'reject', reason, invalidTraffic: invalid } }), 'Claim rejected')) { setRej(null); list.reload(); } }}>Reject claim</button></div>
        </Modal>)}
    </Page>
  );
}
