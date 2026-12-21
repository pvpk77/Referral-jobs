'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ago, inr, num, paiseToRupees, rupeesToPaise } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { safeHref } from '@/lib/safe';
import Link from 'next/link';
import { daysLeft } from '@/lib/format';
import { Async, Avatar, Card, Empty, Field, Icon, Modal, Page, Pill, Progress } from '@/components/ui';
import { PersonLink } from '@/components/adminbits';

interface Row { id: string; title: string; status: string; viewsTarget: number; budgetPaise: number; createdAt: string; brand: string | null; brandId: string; category: string | null;
  task: null | { id: string; status: string; eligibleViews: number; rewardPaise: number; deadlineAt: string; creator: string | null; creatorId: string | null } }
const VIEWS: [string, string][] = [['review', 'Needs review'], ['running', 'Running'], ['finished', 'Finished'], ['rejected', 'Rejected']];
interface Camp { id: string; title: string; targetUrl: string; category: string | null; viewsTarget: number; budgetPaise: number; businessName: string | null; brandId: string; website: string | null; plan: string; createdAt: string; minBudgetPaise: number; targetBudgetPaise: number; imageUrl: string | null; brandAvatarUrl: string | null; preferred: { id: string; name: string; avatarUrl: string | null }[]; walletPaise: number; pastCampaigns: number }

export default function AdminCampaigns() {
  const list = useApi<Camp[]>('/admin/campaigns?status=submitted');
  const [view, setView] = useState('review');
  const all = useApi<Row[]>(view === 'review' ? null : `/admin/campaigns/list?filter=${view}`);
  const [sel, setSel] = useState<{ c: Camp; mode: 'approve' | 'reject' } | null>(null);
  const [reward, setReward] = useState(''); const [days, setDays] = useState('14'); const [pct, setPct] = useState('30'); const [reason, setReason] = useState('');
  const { run, busy } = useAction();
  const open = (c: Camp, mode: 'approve' | 'reject') => { setSel({ c, mode }); setReward(paiseToRupees(Math.floor(c.budgetPaise * 0.75))); setReason(''); };
  const rp = reward ? rupeesToPaise(reward) : 0;
  return (
    <Page title="Campaigns" icon="megaphone" tone="work">
      <div className="filters"><div className="seg">{VIEWS.map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}{k === 'review' && list.data?.length ? ` (${list.data.length})` : ''}</button>)}</div></div>
      {view !== 'review' && (
        <Async state={all}>{(rows) => rows.length === 0 ? <Card><Empty title="No campaigns here" /></Card> : (
          <Card className="pad0"><div className="tw"><table className="tbl">
            <thead><tr><th>Campaign</th><th>Brand</th><th>Creator</th><th>Progress</th><th>Budget</th><th>Time left</th></tr></thead>
            <tbody>{rows.map((c) => { const pct = c.task ? Math.min(100, Math.floor((c.task.eligibleViews * 100) / c.viewsTarget)) : 0; return (
              <tr key={c.id}>
                <td><b>{c.title}</b><div className="row" style={{ gap: 8 }}><Pill s={c.task?.status ?? c.status} />{c.task && <Link href={`/admin/tasks?status=${['assigned', 'in_progress'].includes(c.task.status) ? 'active' : c.task.status}`} className="strong" style={{ color: 'var(--pri)', fontSize: 13 }}>Open task</Link>}</div></td>
                <td>{c.brand && <PersonLink id={c.brandId} role="brand" name={c.brand} size={28} />}</td>
                <td>{c.task?.creator && c.task.creatorId ? <PersonLink id={c.task.creatorId} role="creator" name={c.task.creator} size={28} /> : <span className="mut">{c.task ? 'Not assigned' : '—'}</span>}</td>
                <td style={{ minWidth: 160 }}>{c.task ? <><Progress pct={pct} /><small className="mut">{num(c.task.eligibleViews)} of {num(c.viewsTarget)}</small></> : <span className="mut">{num(c.viewsTarget)} views wanted</span>}</td>
                <td className="strong">{inr(c.budgetPaise)}</td>
                <td>{c.task && ['assigned', 'in_progress'].includes(c.task.status) ? daysLeft(c.task.deadlineAt).text : '—'}</td>
              </tr>); })}</tbody></table></div></Card>)}</Async>)}
      {view === 'review' && <Async state={list}>{(rows) => rows.length === 0 ? <Card><Empty title="Nothing to review" hint="Campaigns brands send for review appear here." /></Card> : (
        <div className="cardlist">{rows.map((c) => (
          <Card key={c.id} className="rv-card">
            <div className="rv-h">
              <div style={{ minWidth: 0 }}>
                <h2>{c.title}</h2>
                <div className="facts"><span><Icon n="link" /> <a href={safeHref(c.targetUrl)} target="_blank" rel="noreferrer">{c.targetUrl}</a></span>{c.category && <span><Icon n="tag" /> {c.category}</span>}<span>Sent {ago(c.createdAt)}</span></div>
              </div>
              <div className="row rv-act"><button className="btn danger" onClick={() => open(c, 'reject')}>Reject</button><button className="btn" onClick={() => open(c, 'approve')}><Icon n="check" />Approve</button></div>
            </div>
            <div className="rv-b">
              {c.imageUrl && <a href={c.imageUrl} target="_blank" rel="noreferrer" className="rv-img"><img src={c.imageUrl} alt="Campaign picture" /></a>}
              <PersonLink id={c.brandId} role="brand" src={c.brandAvatarUrl} name={c.businessName ?? 'Brand'} sub={`${c.plan} plan, wallet ${inr(c.walletPaise)}, ${c.pastCampaigns} earlier ${c.pastCampaigns === 1 ? 'campaign' : 'campaigns'}`} />
              {c.preferred.length > 0 && <div className="asked"><small className="mut">Brand asked for</small><div className="avs">{c.preferred.map((p) => <Link key={p.id} href={`/admin/creators/${p.id}`} title={p.name}><Avatar role="creator" name={p.name} size={30} src={p.avatarUrl} /></Link>)}</div></div>}
              <div className="rv-deal">
                <div><small>Views wanted</small><b>{num(c.viewsTarget)}</b></div>
                <div><small>Budget</small><b>{inr(c.budgetPaise)}</b></div>
                <div><small>{inr(Math.round((c.budgetPaise / c.viewsTarget) * 1000))} per 1,000 views</small>
                  {c.budgetPaise < c.minBudgetPaise * 1.2 ? <span className="pill warn">Close to the floor</span> : c.budgetPaise >= c.targetBudgetPaise ? <span className="pill ok">At or above target</span> : <span className="pill neutral">Below target</span>}</div>
              </div>
            </div>
          </Card>))}</div>)}
      </Async>}
      {sel && (
        <Modal title={sel.mode === 'approve' ? `Approve ${sel.c.title}` : `Reject ${sel.c.title}`} onClose={() => setSel(null)}>
          {sel.mode === 'approve' ? (
            <>
              <Field label="Creator reward in ₹">
                <div className="col" style={{ gap: 8 }}>
                  <div className="presets" role="group" aria-label="Share of budget">{[60, 70, 75, 80].map((p) => <button type="button" key={p} className={Math.round((rp / sel.c.budgetPaise) * 100) === p ? 'on' : ''} onClick={() => setReward(paiseToRupees(Math.floor((sel.c.budgetPaise * p) / 100)))}>{p}% of budget</button>)}</div>
                  <input className="in" inputMode="decimal" value={reward} onChange={(e) => setReward(e.target.value)} />
                </div>
              </Field>
              <div className="split" aria-hidden="true"><i className="sc" style={{ width: `${sel.c.budgetPaise ? Math.min(100, (rp / sel.c.budgetPaise) * 100) : 0}%` }} /><i className="sp2" /></div>
              <div className="grid g3">
                <div><small className="mut">Creator earns</small><div className="strong">{inr(rp)}</div></div>
                <div><small className="mut">Platform keeps</small><div className="strong">{inr(Math.max(0, sel.c.budgetPaise - rp))} ({sel.c.budgetPaise ? Math.round(((sel.c.budgetPaise - rp) / sel.c.budgetPaise) * 100) : 0}%)</div></div>
                <div><small className="mut">Brand budget</small><div className="strong">{inr(sel.c.budgetPaise)}</div></div>
              </div>
              <div className="grid g2"><Field label="Deadline (days from now)"><input className="in" type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} /></Field>
                <Field label="Minimum delivery %" hint="Below this, the reward is zero."><input className="in" type="number" min={0} max={100} value={pct} onChange={(e) => setPct(e.target.value)} /></Field></div>
              {rp > sel.c.budgetPaise && <div className="note bad">The reward cannot be more than the budget.</div>}
            </>) : <Field label="Reason shown to the brand" hint="Their budget goes back to their wallet."><textarea className="in" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
          <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setSel(null)}>Cancel</button>
            <button className={sel.mode === 'approve' ? 'btn' : 'btn danger'} disabled={busy || (sel.mode === 'reject' ? !reason.trim() : !rp || rp > sel.c.budgetPaise)} onClick={async () => {
              const body = sel.mode === 'approve' ? { decision: 'approve', rewardPaise: rp, deadlineAt: new Date(Date.now() + Number(days) * 86400_000).toISOString(), minDeliveryPct: Number(pct) } : { decision: 'reject', reason };
              if (await run(() => api(`/admin/campaigns/${sel.c.id}/decision`, { body }), sel.mode === 'approve' ? 'Approved. The task is ready to assign.' : 'Rejected. Budget returned.')) { setSel(null); list.reload(); }
            }}>{sel.mode === 'approve' ? 'Approve' : 'Reject'}</button></div>
        </Modal>)}
    </Page>
  );
}
