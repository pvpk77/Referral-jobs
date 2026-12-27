'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { ago, inr, num } from '@/lib/format';
import { useApi, useDeferred } from '@/lib/hooks';
import { Avatar, Empty, Icon, Meter, Page, Skeleton } from '@/components/ui';
import type { ListUser } from '@/components/people';
import { AdminPostViews } from '@/components/PostViews';
import { Donut, Section, SplitBar, Traffic, Workspace, useSelected } from '@/components/work';

interface Claim { id: string; taskId: string; title: string; creator: string; creatorId: string; brand: string | null; brandId: string; reliability: number | null; pastApproved: number; pastRejected: number; systemCreated: boolean; deliveredViews: number; targetViews: number; requestedAt: string; quote: { deliveryPct: number; rewardPaise: number; chargePaise: number; refundPaise: number; marginPaise: number; belowMinimum?: boolean } }

function ClaimCard({ c, on, onOpen, pic }: { c: Claim; on: boolean; onOpen: () => void; pic?: string | null }) {
  return (
    <button className={`wcard${on ? ' on' : ''}`} onClick={onOpen} aria-pressed={on}>
      <span className="w-row">
        <Avatar role="creator" name={c.creator} size={44} src={pic} />
        <span className="col" style={{ gap: 0, minWidth: 0, flex: 1 }}><b style={{ fontSize: 15 }}>{c.creator}</b><small className="mut">{c.brand}</small></span>
        <small className="mut">{ago(c.requestedAt)}</small>
      </span>
      <span className="w-title">{c.title}</span>
      <span className="tk-mid">
        <Donut pct={c.quote.deliveryPct} size={56} />
        <span className="tk-v"><b>{num(c.deliveredViews)}</b><small>of {num(c.targetViews)} views</small></span>
        <span className="col" style={{ alignItems: 'flex-end', gap: 2 }}><b style={{ fontSize: 18, color: c.quote.belowMinimum ? 'var(--bad)' : 'var(--ink)' }}>{inr(c.quote.rewardPaise)}</b><small className="mut">Creator earns</small></span>
      </span>
      <span className="row wrap" style={{ gap: 6 }}>
        {c.systemCreated ? <span className="badge info"><Icon n="clock" />Raised at the deadline</span> : <span className="badge ok"><Icon n="check" />Asked by the creator</span>}
        {c.quote.belowMinimum && <span className="badge bad">Below the minimum</span>}
        {c.pastRejected > 0 && <span className="badge warn">{c.pastRejected} rejected before</span>}
      </span>
    </button>
  );
}

function ClaimDetail({ c, pic, onDecided, after }: { c: Claim; pic?: string | null; onDecided: () => void; after: () => unknown }) {
  const [mode, setMode] = useState<'approve' | 'reject'>('approve');
  const [reason, setReason] = useState(''); const [invalid, setInvalid] = useState(false);
  const { defer } = useDeferred();
  const q = c.quote;
  // The card leaves at once; the decision is sent after the Undo window.
  const decide = () => {
    const body = mode === 'approve' ? { decision: 'approve' } : { decision: 'reject', reason, invalidTraffic: invalid };
    defer({ id: c.id, label: mode === 'approve' ? `Approved ${c.creator}'s claim, ${inr(q.rewardPaise)}` : `Rejected ${c.creator}'s claim`, commit: () => api(`/admin/claims/${c.id}/decision`, { body }), after });
    onDecided();
  };
  return (
    <div className="ws"><div className="ws-in">
      <div className="ws-head">
        <h2>{c.title}</h2>
        <div className="row wrap" style={{ gap: 6 }}>{c.systemCreated ? <span className="badge info">Raised automatically at the deadline</span> : <span className="badge ok">Asked by the creator</span>}<span className="mut" style={{ fontSize: 13 }}>{ago(c.requestedAt)}</span></div>
      </div>
      <div className="people2">
        <Link className="pbox" href={`/admin/creators?p=${c.creatorId}`}><Avatar role="creator" name={c.creator} size={40} src={pic} /><span><b>{c.creator}</b><small>{c.pastApproved} approved, {c.pastRejected} rejected before</small></span></Link>
        <Link className="pbox" href={`/admin/brands?p=${c.brandId}`}><Avatar role="brand" name={c.brand ?? 'Brand'} size={40} /><span><b>{c.brand}</b><small>Brand</small></span></Link>
      </div>
      <div className="ws-grid">
        <div className="ws-col">
          <Section title="Delivered">
            <div className="ws-box"><div className="tk-mid"><Donut pct={q.deliveryPct} size={92} /><div className="bigfigs" style={{ flex: 1, gridTemplateColumns: '1fr 1fr' }}><div><b>{num(c.deliveredViews)}</b><small>of {num(c.targetViews)} views</small></div><div><b>{q.deliveryPct}%</b><small>of the target</small></div></div></div>
              {q.belowMinimum && <div className="warnline bad" style={{ marginTop: 12 }}><Icon n="x" />Below the minimum delivery, so the creator earns nothing.</div>}</div>
          </Section>
          <Section title="Views from the creator's post"><AdminPostViews taskId={c.taskId} canEdit onChanged={after} /></Section>
          <Section title="Where every link visit went"><Traffic taskId={c.taskId} /></Section>
        </div>
        <div className="ws-col">
          <Section title="Money if you approve">
            <div className="ws-box">
              <div className="bigfigs" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 14 }}><div><b>{inr(q.chargePaise)}</b><small>Brand is charged</small></div><div><b>{inr(q.refundPaise)}</b><small>Goes back to the brand</small></div></div>
              <SplitBar parts={[{ label: 'Creator', value: q.rewardPaise, tone: 'cr', text: inr(q.rewardPaise) }, { label: 'Platform', value: q.marginPaise, tone: 'pl', text: inr(q.marginPaise) }, { label: 'Back to brand', value: q.refundPaise, tone: 'back', text: inr(q.refundPaise) }]} />
            </div>
          </Section>
          <Section title="Creator's record">
            <div className="ws-box"><div className="track"><span className="mut" style={{ fontSize: 13 }}>Reliability</span><Meter pct={c.reliability ?? 0} /><b>{c.reliability ?? '—'}</b></div></div>
          </Section>
          <Section title="Your decision">
            <div className="decide">
              <div className="seg2"><button className={mode === 'approve' ? 'on' : ''} onClick={() => setMode('approve')}>Approve</button><button className={`r${mode === 'reject' ? ' on' : ''}`} onClick={() => setMode('reject')}>Reject</button></div>
              {mode === 'approve' ? (
                <div className="decide-in">
                  <p style={{ margin: 0, fontSize: 14 }}><b>{c.creator}</b> gets <b>{inr(q.rewardPaise)}</b> in their wallet. <b>{c.brand ?? 'The brand'}</b> pays <b>{inr(q.chargePaise)}</b> and gets <b>{inr(q.refundPaise)}</b> back.</p>
                  <button className="btn bigbtn" onClick={decide}><Icon n="check" />Approve and pay</button>
                </div>
              ) : (
                <div className="decide-in">
                  <label><span className="lbl2">Reason</span><textarea className="in" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What did you find?" /></label>
                  <label className="row" style={{ gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={invalid} onChange={(e) => setInvalid(e.target.checked)} style={{ marginTop: 3 }} /><span style={{ fontSize: 13.5 }}>The traffic was not real. Lowers {c.creator}&apos;s reliability by 15.</span></label>
                  <small className="mut">The brand gets its full {inr(q.chargePaise + q.refundPaise)} back and the creator earns nothing.</small>
                  <button className="btn danger bigbtn" disabled={!reason.trim()} onClick={decide}>Reject claim</button>
                </div>)}
            </div>
          </Section>
        </div>
      </div>
    </div></div>
  );
}

export default function Claims() {
  const list = useApi<Claim[]>('/admin/claims');
  const creators = useApi<ListUser[]>('/admin/users?role=creator');
  const pics = useMemo(() => new Map((creators.data ?? []).map((p) => [p.id, p.avatarUrl])), [creators.data]);
  const [open, setOpen] = useSelected();
  const { hidden } = useDeferred();
  const rows = (list.data ?? []).filter((c) => !hidden.has(c.id));
  // On a wide screen, start with the oldest claim open: checking claims is the whole job of this page.
  useEffect(() => { if (!open && rows.length && window.innerWidth > 1200) setOpen(rows[0]!.id); }, [rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const sel = rows.find((c) => c.id === open);
  const sum = (f: (c: Claim) => number) => rows.reduce((a, c) => a + f(c), 0);
  return (
    <Page title="Claims" icon="shield" tone="work">
      {list.data && rows.length > 0 && (
        <div className="csum">
          <div><b>{rows.length}</b><small>Waiting for you</small></div>
          <div><b>{inr(sum((c) => c.quote.rewardPaise))}</b><small>To creators if approved</small></div>
          <div><b>{inr(sum((c) => c.quote.chargePaise))}</b><small>Charged to brands</small></div>
          <div><b>{rows.filter((c) => c.quote.belowMinimum || c.systemCreated).length}</b><small>Raised at deadline or below minimum</small></div>
        </div>)}
      <Workspace open={!!sel} onClose={() => setOpen(null)}
        empty={list.data && rows.length === 0 ? <div className="pempty"><Empty art="all-caught-up" title="No claims waiting" hint="Claims appear when a creator reaches the target or a task passes its deadline." /></div> : undefined}
        list={!list.data ? <Skeleton kind="cards" n={4} /> : rows.map((c) => <ClaimCard key={c.id} c={c} on={open === c.id} onOpen={() => setOpen(open === c.id ? null : c.id)} pic={pics.get(c.creatorId)} />)}
        detail={sel ? <ClaimDetail key={sel.id} c={sel} pic={pics.get(sel.creatorId)} after={list.reload}
          onDecided={() => { const next = rows.find((r) => r.id !== sel.id); setOpen(next && window.innerWidth > 1200 ? next.id : null); }} /> : null} />
    </Page>
  );
}
