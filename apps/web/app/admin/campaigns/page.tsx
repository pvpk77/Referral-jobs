'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { ago, daysLeft, inr, num, paiseToRupees, rupeesToPaise } from '@/lib/format';
import { useApi, useDeferred } from '@/lib/hooks';
import { safeHref } from '@/lib/safe';
import { Avatar, Empty, Icon, Img, Page, Pill, Skeleton } from '@/components/ui';
import { Donut, Pipeline, RateGauge, Section, SplitBar, Workspace, useSelected, type Stage } from '@/components/work';

interface Camp { id: string; title: string; targetUrl: string; category: string | null; viewsTarget: number; budgetPaise: number; businessName: string | null; brandId: string; website: string | null; plan: string; createdAt: string; minBudgetPaise: number; targetBudgetPaise: number; imageUrl: string | null; brandAvatarUrl: string | null; preferred: { id: string; name: string; avatarUrl: string | null }[]; walletPaise: number; pastCampaigns: number }
interface Row { id: string; title: string; status: string; viewsTarget: number; budgetPaise: number; createdAt: string; brand: string | null; brandId: string; category: string | null; imageUrl: string | null; brandAvatarUrl: string | null; creatorAvatarUrl: string | null;
  task: null | { id: string; status: string; eligibleViews: number; rewardPaise: number; deadlineAt: string; creator: string | null; creatorId: string | null } }

const per1k = (budget: number, views: number) => Math.round((budget / Math.max(1, views)) * 1000);
const rateTone = (c: Camp) => (c.budgetPaise < c.minBudgetPaise ? 'bad' : c.budgetPaise < c.minBudgetPaise * 1.2 ? 'warn' : c.budgetPaise >= c.targetBudgetPaise ? 'ok' : 'mid');
const rateWords: Record<string, string> = { bad: 'Below the floor', warn: 'Close to the floor', mid: 'Below target', ok: 'At or above target' };
const catIcon = (c: string | null) => (c === 'education' ? 'trophy' : c === 'food' ? 'heart' : c === 'jobs' ? 'idcard' : 'megaphone');
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') + new URL(u).pathname.replace(/\/$/, ''); } catch { return u; } };
const stageOf = (r: Row) => (r.status === 'submitted' ? 'review' : r.status === 'rejected' ? 'rejected' : r.status === 'completed' ? 'finished' : 'running');

function Cover({ img, cat, children, className = '' }: { img: string | null; cat: string | null; children?: React.ReactNode; className?: string }) {
  return (
    <span className={`cc-cover c-${cat ?? 'other'}${img ? ' pic' : ''} ${className}`} style={img ? ({ '--img': `url(${img})` } as React.CSSProperties) : undefined}>
      {!img && <span className="cc-ph"><Icon n={catIcon(cat)} /></span>}{children}
    </span>
  );
}

function ReviewCard({ c, on, onOpen }: { c: Camp; on: boolean; onOpen: () => void }) {
  const t = rateTone(c);
  return (
    <button className={`wcard cc${on ? ' on' : ''}`} onClick={onOpen} aria-pressed={on}>
      <Cover img={c.imageUrl} cat={c.category}><span className="cc-tag">{c.category ?? 'Other'}</span><span className="cc-when">{ago(c.createdAt)}</span></Cover>
      <span className="cc-body">
        <span className="w-title">{c.title}</span>
        <span className="w-row"><Avatar role="brand" name={c.businessName ?? 'Brand'} size={28} src={c.brandAvatarUrl} /><span className="w-sub"><b style={{ color: 'var(--ink)' }}>{c.businessName}</b>{c.plan} plan</span></span>
        <span className="w-figs">
          <span><b>{num(c.viewsTarget)}</b><small>Views wanted</small></span>
          <span><b>{inr(c.budgetPaise)}</b><small>Offer</small></span>
          <span className={`rate r-${t}`}><b>{inr(per1k(c.budgetPaise, c.viewsTarget))}</b><small>Per 1,000</small></span>
        </span>
        <span className="w-foot">
          <span className={`badge ${t === 'ok' ? 'ok' : t === 'bad' ? 'bad' : t === 'warn' ? 'warn' : ''}`}>{rateWords[t]}</span>
          {c.preferred.length > 0 && <span className="w-row" style={{ gap: 6 }}><span className="avpair">{c.preferred.slice(0, 3).map((p) => <Avatar key={p.id} role="creator" name={p.name} size={24} src={p.avatarUrl} />)}</span>requested</span>}
        </span>
      </span>
    </button>
  );
}

function RowCard({ r, on, onOpen }: { r: Row; on: boolean; onOpen: () => void }) {
  const pct = r.task ? Math.min(100, (r.task.eligibleViews / Math.max(1, r.viewsTarget)) * 100) : 0;
  const dl = r.task && ['assigned', 'in_progress'].includes(r.task.status) ? daysLeft(r.task.deadlineAt) : null;
  return (
    <button className={`wcard cc${on ? ' on' : ''}`} onClick={onOpen} aria-pressed={on}>
      <Cover img={r.imageUrl} cat={r.category}><span className="cc-tag">{r.category ?? 'Other'}</span><span className="cc-when"><Pill s={r.task?.status ?? r.status} /></span></Cover>
      <span className="cc-body">
        <span className="w-title">{r.title}</span>
        <span className="w-row">
          <span className="avpair"><Avatar role="brand" name={r.brand ?? 'Brand'} size={28} src={r.brandAvatarUrl} />{r.task?.creator && <Avatar role="creator" name={r.task.creator} size={28} src={r.creatorAvatarUrl} />}</span>
          <span className="w-sub">{r.brand}{r.task?.creator ? `, with ${r.task.creator}` : r.task ? ', no creator yet' : ''}</span>
        </span>
        {r.task ? (
          <span className="tk-mid"><Donut pct={pct} size={52} /><span className="tk-v"><b>{num(r.task.eligibleViews)}</b><small>of {num(r.viewsTarget)} views</small></span>{dl && <span className={`due${dl.tone === 'warn' ? ' soon' : dl.tone === 'bad' ? ' over' : ''}`}><Icon n="clock" />{dl.text}</span>}</span>
        ) : <span className="w-figs"><span><b>{num(r.viewsTarget)}</b><small>Views wanted</small></span><span><b>{inr(r.budgetPaise)}</b><small>Offer</small></span><span><b>{ago(r.createdAt)}</b><small>Sent</small></span></span>}
      </span>
    </button>
  );
}

function ReviewDetail({ c, onDecided, after }: { c: Camp; onDecided: () => void; after: () => unknown }) {
  const [mode, setMode] = useState<'approve' | 'reject'>('approve');
  const [reward, setReward] = useState(paiseToRupees(Math.floor(c.budgetPaise * 0.75)));
  const [days, setDays] = useState('14'); const [pct, setPct] = useState('30'); const [reason, setReason] = useState('');
  const { defer } = useDeferred();
  const rp = reward ? rupeesToPaise(reward) : 0;
  const share = c.budgetPaise ? Math.round((rp / c.budgetPaise) * 100) : 0;
  const t = rateTone(c);
  // The card leaves at once; the decision is sent after the Undo window.
  const submit = () => {
    const body = mode === 'approve' ? { decision: 'approve', rewardPaise: rp, deadlineAt: new Date(Date.now() + Number(days) * 86400_000).toISOString(), minDeliveryPct: Number(pct) } : { decision: 'reject', reason };
    defer({ id: c.id, label: mode === 'approve' ? `Approved "${c.title}". The task is ready to assign.` : `Rejected "${c.title}". The budget goes back to the brand.`, commit: () => api(`/admin/campaigns/${c.id}/decision`, { body }), after });
    onDecided();
  };
  return (
    <div className="ws">
      {c.imageUrl ? <a className="ws-cover" href={c.imageUrl} target="_blank" rel="noreferrer"><Img src={c.imageUrl} alt="Campaign picture" eager /></a> : <div className="ws-cover ph"><Icon n={catIcon(c.category)} /></div>}
      <div className="ws-in">
        <div className="ws-head">
          <h2>{c.title}</h2>
          <div className="row wrap" style={{ gap: 8 }}><span className="badge warn">Needs review</span>{c.category && <span className="badge">{c.category}</span>}<span className="mut" style={{ fontSize: 13 }}>Sent {ago(c.createdAt)}</span></div>
          <a className="ws-link" href={safeHref(c.targetUrl)} target="_blank" rel="noreferrer"><Icon n="link" />{host(c.targetUrl)}</a>
        </div>
        <div className="ws-grid">
          <div className="ws-col">
            <Section title="The offer">
              <div className="ws-box">
                <div className="bigfigs"><div><b>{num(c.viewsTarget)}</b><small>Views wanted</small></div><div><b>{inr(c.budgetPaise)}</b><small>Offer</small></div><div><b className={`rate r-${t}`}>{inr(per1k(c.budgetPaise, c.viewsTarget))}</b><small>Per 1,000 views</small></div></div>
                <RateGauge rate={per1k(c.budgetPaise, c.viewsTarget)} floor={per1k(c.minBudgetPaise, c.viewsTarget)} target={per1k(c.targetBudgetPaise, c.viewsTarget)} />
                <span className={`badge ${t === 'ok' ? 'ok' : t === 'bad' ? 'bad' : t === 'warn' ? 'warn' : ''}`}>{rateWords[t]}</span>
              </div>
            </Section>
            <Section title="Brand">
              <Link className="pbox" href={`/admin/brands?p=${c.brandId}`}><Avatar role="brand" name={c.businessName ?? 'Brand'} size={44} src={c.brandAvatarUrl} /><span><b>{c.businessName}</b><small>{c.plan} plan, {c.pastCampaigns} earlier {c.pastCampaigns === 1 ? 'campaign' : 'campaigns'}</small></span></Link>
              <div className="ws-box tint" style={{ marginTop: 10 }}><div className="bigfigs" style={{ gridTemplateColumns: '1fr 1fr' }}><div><b style={{ fontSize: 20 }}>{inr(c.walletPaise)}</b><small>Free in wallet</small></div><div><b style={{ fontSize: 20 }}>{c.website ? host(c.website) : '—'}</b><small>Website</small></div></div></div>
            </Section>
            {c.preferred.length > 0 && (
              <Section title="Creators the brand asked for">
                <div className="col" style={{ gap: 8 }}>{c.preferred.map((p) => <Link key={p.id} className="pbox" href={`/admin/creators?p=${p.id}`}><Avatar role="creator" name={p.name} size={36} src={p.avatarUrl} /><span><b>{p.name}</b><small>Open profile</small></span></Link>)}</div>
              </Section>)}
          </div>
          <div className="ws-col">
            <Section title="Your decision">
              <div className="decide">
                <div className="seg2"><button className={mode === 'approve' ? 'on' : ''} onClick={() => setMode('approve')}>Approve</button><button className={`r${mode === 'reject' ? ' on' : ''}`} onClick={() => setMode('reject')}>Reject</button></div>
                {mode === 'approve' ? (
                  <div className="decide-in">
                    <div><span className="lbl2">Creator reward</span>
                      <div className="chipsel">{[60, 70, 75, 80].map((p) => <button key={p} className={share === p ? 'on' : ''} onClick={() => setReward(paiseToRupees(Math.floor((c.budgetPaise * p) / 100)))}>{p}%</button>)}</div>
                      <input className="in" style={{ marginTop: 8 }} inputMode="decimal" aria-label="Creator reward in rupees" value={reward} onChange={(e) => setReward(e.target.value)} /></div>
                    <SplitBar parts={[{ label: 'Creator', value: rp, tone: 'cr', text: inr(rp) }, { label: 'Platform', value: Math.max(0, c.budgetPaise - rp), tone: 'pl', text: inr(Math.max(0, c.budgetPaise - rp)) }]} />
                    <div><span className="lbl2">Deadline</span><div className="chipsel">{['7', '10', '14', '21'].map((d) => <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{d} days</button>)}</div></div>
                    <div><span className="lbl2">Minimum delivery</span><div className="chipsel">{['20', '30', '40', '50'].map((d) => <button key={d} className={pct === d ? 'on' : ''} onClick={() => setPct(d)}>{d}%</button>)}</div><small className="mut">Below this, the creator earns nothing.</small></div>
                    {rp > c.budgetPaise && <div className="warnline bad"><Icon n="x" />The reward cannot be more than the offer.</div>}
                    <button className="btn bigbtn" disabled={!rp || rp > c.budgetPaise} onClick={submit}><Icon n="check" />Approve campaign</button>
                  </div>
                ) : (
                  <div className="decide-in">
                    <label><span className="lbl2">Reason shown to the brand</span><textarea className="in" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What should they change?" /></label>
                    <small className="mut">Their {inr(c.budgetPaise)} goes back to their wallet.</small>
                    <button className="btn danger bigbtn" disabled={!reason.trim()} onClick={submit}>Reject campaign</button>
                  </div>)}
              </div>
            </Section>
          </div>
        </div>
      </div>
    </div>
  );
}

function RowDetail({ r }: { r: Row }) {
  const pct = r.task ? Math.min(100, (r.task.eligibleViews / Math.max(1, r.viewsTarget)) * 100) : 0;
  return (
    <div className="ws">
      {r.imageUrl ? <div className="ws-cover"><Img src={r.imageUrl} alt="Campaign picture" eager /></div> : <div className="ws-cover ph"><Icon n={catIcon(r.category)} /></div>}
      <div className="ws-in">
        <div className="ws-head"><h2>{r.title}</h2><div className="row wrap" style={{ gap: 8 }}><Pill s={r.task?.status ?? r.status} />{r.category && <span className="badge">{r.category}</span>}<span className="mut" style={{ fontSize: 13 }}>Sent {ago(r.createdAt)}</span></div></div>
        <div className="people2">
          <Link className="pbox" href={`/admin/brands?p=${r.brandId}`}><Avatar role="brand" name={r.brand ?? 'Brand'} size={40} src={r.brandAvatarUrl} /><span><b>{r.brand}</b><small>Brand</small></span></Link>
          {r.task?.creatorId ? <Link className="pbox" href={`/admin/creators?p=${r.task.creatorId}`}><Avatar role="creator" name={r.task.creator ?? ''} size={40} src={r.creatorAvatarUrl} /><span><b>{r.task.creator}</b><small>Creator</small></span></Link>
            : <div className="pbox"><span><b>{r.task ? 'No creator yet' : 'No task'}</b><small>{r.task ? 'Assign one in Tasks' : r.status === 'rejected' ? 'Campaign was rejected' : ''}</small></span></div>}
        </div>
        {r.task && (
          <div className="ws-box"><div className="tk-mid"><Donut pct={pct} size={84} /><div className="bigfigs" style={{ flex: 1 }}><div><b>{num(r.task.eligibleViews)}</b><small>of {num(r.viewsTarget)} views</small></div><div><b>{inr(r.task.rewardPaise)}</b><small>Creator reward</small></div><div><b>{inr(r.budgetPaise)}</b><small>Brand offer</small></div></div></div></div>)}
        {r.task && <Link className="btn sec" href={`/admin/tasks?p=${r.task.id}`} style={{ alignSelf: 'flex-start' }}>Open the task</Link>}
      </div>
    </div>
  );
}

export default function AdminCampaigns() {
  const review = useApi<Camp[]>('/admin/campaigns?status=submitted');
  const all = useApi<Row[]>('/admin/campaigns/list?filter=all');
  const [stage, setStage] = useState('review');
  const [open, setOpen] = useSelected();
  const { hidden } = useDeferred();
  const toReview = (review.data ?? []).filter((c) => !hidden.has(c.id));
  const rows = useMemo(() => (all.data ?? []).filter((r) => stageOf(r) === stage), [all.data, stage]);
  const n = (k: string) => (all.data ? all.data.filter((r) => stageOf(r) === k).length : null);
  const stages: Stage[] = [
    { key: 'review', label: 'Needs review', count: review.data ? toReview.length : null, sub: toReview.length ? `${inr(toReview.reduce((a, c) => a + c.budgetPaise, 0))} offered` : 'All reviewed', tone: 'warn' },
    { key: 'running', label: 'Running', count: n('running'), sub: all.data ? `${all.data.filter((r) => stageOf(r) === 'running' && r.task?.creator).length} with a creator` : undefined, tone: 'info' },
    { key: 'finished', label: 'Finished', count: n('finished'), tone: 'ok' },
    { key: 'rejected', label: 'Rejected', count: n('rejected'), tone: 'bad' },
  ];
  const after = () => Promise.all([review.reload(), all.reload()]);
  const selReview = stage === 'review' ? toReview.find((c) => c.id === open) : undefined;
  const selRow = stage !== 'review' ? all.data?.find((r) => r.id === open) : undefined;
  const items = stage === 'review' ? toReview : rows;
  return (
    <Page title="Campaigns" icon="megaphone" tone="work">
      <Pipeline label="Campaign stages" stages={stages} value={stage} onChange={(k) => { setStage(k); setOpen(null); }} />
      <Workspace open={!!(selReview || selRow)} onClose={() => setOpen(null)}
        empty={(stage === 'review' ? review.data : all.data) && items.length === 0 ? <div className="pempty"><Empty art={stage === 'review' ? 'all-caught-up' : 'empty-campaigns'} title={stage === 'review' ? 'Nothing to review' : 'No campaigns here'} hint={stage === 'review' ? 'Campaigns brands send appear here.' : undefined} /></div> : undefined}
        list={!(stage === 'review' ? review.data : all.data) ? <Skeleton kind="cards" n={4} /> : stage === 'review'
          ? toReview.map((c) => <ReviewCard key={c.id} c={c} on={open === c.id} onOpen={() => setOpen(open === c.id ? null : c.id)} />)
          : rows.map((r) => <RowCard key={r.id} r={r} on={open === r.id} onOpen={() => setOpen(open === r.id ? null : r.id)} />)}
        detail={selReview ? <ReviewDetail key={selReview.id} c={selReview} after={after} onDecided={() => { const next = toReview.find((x) => x.id !== selReview.id); setOpen(next && window.innerWidth > 1200 ? next.id : null); }} /> : selRow ? <RowDetail r={selRow} /> : null} />
    </Page>
  );
}
