'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ago, inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Empty, Field, Icon, Modal, Page, Progress } from '@/components/ui';
import { Confirm, PersonLink } from '@/components/adminbits';

interface Claim { id: string; taskId: string; title: string; creator: string; creatorId: string; brand: string | null; brandId: string; reliability: number | null; pastApproved: number; pastRejected: number; systemCreated: boolean; deliveredViews: number; targetViews: number; requestedAt: string; quote: { deliveryPct: number; rewardPaise: number; chargePaise: number; refundPaise: number; marginPaise: number; belowMinimum?: boolean } }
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
          {peak && <div className="note bad">More than 60% of counted views came in one day. Look closer before approving.</div>}
          <div className="chips">{Object.entries(d.reasons).map(([k, n]) => <span key={k} className="chip"><b>{num(n)}</b> {WHY[k] ?? k}</span>)}</div>
        </div>);
    }}</Async>
  );
}

export default function Claims() {
  const list = useApi<Claim[]>('/admin/claims');
  const [ok, setOk] = useState<Claim | null>(null);
  const [rej, setRej] = useState<Claim | null>(null);
  const [reason, setReason] = useState(''); const [invalid, setInvalid] = useState(false);
  const { run, busy } = useAction();
  return (
    <Page title="Claims" icon="shield" tone="work">
      <Async state={list}>{(rows) => rows.length === 0 ? <Card><Empty title="No claims waiting" hint="Claims appear when a creator reaches the target or a task passes its deadline." /></Card> : (
        <div className="cardlist">{rows.map((c) => (
          <Card key={c.id}><div className="col" style={{ gap: 16 }}>
            <div className="row wrap" style={{ gap: 20, alignItems: 'flex-start' }}>
              <div style={{ flex: '2 1 280px', minWidth: 0 }}>
                <h2>{c.title}</h2><small className="mut">{c.systemCreated ? 'Raised automatically after the deadline' : 'Requested by the creator'}, {ago(c.requestedAt)}</small>
                <div className="row wrap" style={{ gap: 20, marginTop: 12 }}>
                  <PersonLink id={c.creatorId} role="creator" name={c.creator} size={34} sub={`${c.pastApproved} approved, ${c.pastRejected} rejected${c.reliability !== null ? `, reliability ${c.reliability}` : ''}`} />
                  {c.brand && <PersonLink id={c.brandId} role="brand" name={c.brand} size={34} sub="Brand" />}
                </div>
              </div>
              <div style={{ flex: '1 1 260px', maxWidth: 420 }}>
                <div className="row" style={{ marginBottom: 6 }}><b>{num(c.deliveredViews)}</b><span className="mut">of {num(c.targetViews)} views</span><div className="sp" /><b>{c.quote.deliveryPct}%</b></div>
                <Progress pct={c.quote.deliveryPct} />
              </div>
            </div>
            <Traffic taskId={c.taskId} />
            <div className="grid g4">
              <div><small className="mut">Creator earns</small><div className="strong">{inr(c.quote.rewardPaise)}</div>{c.quote.belowMinimum && <small className="err">Below the minimum, so zero</small>}</div>
              <div><small className="mut">Brand charged</small><div className="strong">{inr(c.quote.chargePaise)}</div></div>
              <div><small className="mut">Returned to brand</small><div className="strong">{inr(c.quote.refundPaise)}</div></div>
              <div><small className="mut">Platform keeps</small><div className="strong">{inr(c.quote.marginPaise)}</div></div>
            </div>
            <div className="row"><button className="btn" disabled={busy} onClick={() => setOk(c)}><Icon n="check" />Approve</button>
              <button className="btn danger" onClick={() => { setRej(c); setReason(''); setInvalid(false); }}>Reject</button></div>
          </div></Card>))}</div>)}
      </Async>
      {ok && (
        <Confirm title={`Approve ${ok.title}`} confirm="Approve and pay" busy={busy} onClose={() => setOk(null)}
          onYes={async () => { if (await run(() => api(`/admin/claims/${ok.id}/decision`, { body: { decision: 'approve' } }), 'Claim approved')) { setOk(null); list.reload(); } }}>
          <p style={{ margin: 0 }}><b>{ok.creator}</b> is credited <b>{inr(ok.quote.rewardPaise)}</b>. <b>{ok.brand ?? 'The brand'}</b> is charged <b>{inr(ok.quote.chargePaise)}</b> and gets <b>{inr(ok.quote.refundPaise)}</b> back.</p>
        </Confirm>)}
      {rej && (
        <Modal title={`Reject ${rej.title}`} onClose={() => setRej(null)}>
          <p style={{ margin: 0 }}>The brand&apos;s full budget goes back to their wallet and the creator earns nothing.</p>
          <Field label="Reason"><textarea className="in" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <label className="row"><input type="checkbox" checked={invalid} onChange={(e) => setInvalid(e.target.checked)} /><span>The traffic was invalid (lowers the creator&apos;s reliability by 15)</span></label>
          <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setRej(null)}>Cancel</button>
            <button className="btn danger" disabled={busy || !reason.trim()} onClick={async () => { if (await run(() => api(`/admin/claims/${rej.id}/decision`, { body: { decision: 'reject', reason, invalidTraffic: invalid } }), 'Claim rejected')) { setRej(null); list.reload(); } }}>Reject claim</button></div>
        </Modal>)}
    </Page>
  );
}
