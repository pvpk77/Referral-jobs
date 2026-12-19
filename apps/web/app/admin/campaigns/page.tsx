'use client';
import { safeHref } from '@/lib/safe';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date, inr, num, paiseToRupees, rupeesToPaise } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Avatar, Card, Empty, Field, Modal, Page, RoleBadge } from '@/components/ui';

interface Camp { id: string; title: string; targetUrl: string; category: string | null; viewsTarget: number; budgetPaise: number; businessName: string | null; website: string | null; plan: string; createdAt: string; minBudgetPaise: number }

export default function AdminCampaigns() {
  const list = useApi<Camp[]>('/admin/campaigns?status=submitted');
  const [sel, setSel] = useState<{ c: Camp; mode: 'approve' | 'reject' } | null>(null);
  const [reward, setReward] = useState(''); const [days, setDays] = useState('14'); const [pct, setPct] = useState('30'); const [reason, setReason] = useState('');
  const { run, busy } = useAction();
  const open = (c: Camp, mode: 'approve' | 'reject') => { setSel({ c, mode }); setReward(paiseToRupees(Math.floor(c.budgetPaise * 0.75))); setReason(''); };
  const rp = reward ? rupeesToPaise(reward) : 0;
  return (
    <Page title="Campaign requests" icon="megaphone" tone="work" sub="Approve with the reward you want creators to earn, or reject with a reason. Rejecting returns the brand's budget.">
      <Async state={list}>{(rows) => rows.length === 0 ? <Card><Empty title="Nothing to review" hint="Campaigns that brands send for review appear here." /></Card> : (
        <div className="col">{rows.map((c) => (
          <Card key={c.id}><div className="row wrap" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: 1, minWidth: 260 }}><div className="row" style={{ gap: 10, marginBottom: 8 }}><Avatar role="brand" name={c.businessName ?? 'Brand'} size={34} /><span className="strong">{c.businessName ?? 'Brand'}</span><RoleBadge role="brand" /></div><h2>{c.title}</h2><div className="mut">{c.plan} plan · sent {date(c.createdAt)}</div>
              <a href={safeHref(c.targetUrl)} target="_blank" rel="noreferrer" style={{ color: 'var(--pri)' }}>{c.targetUrl}</a></div>
            <div className="col" style={{ gap: 2 }}><b>{num(c.viewsTarget)} views</b><span>Budget {inr(c.budgetPaise)}</span><small className="mut">Minimum {inr(c.minBudgetPaise)}</small></div>
            <div className="row"><button className="btn" onClick={() => open(c, 'approve')}>Approve</button><button className="btn danger" onClick={() => open(c, 'reject')}>Reject</button></div>
          </div></Card>))}</div>)}
      </Async>
      {sel && (
        <Modal title={sel.mode === 'approve' ? `Approve: ${sel.c.title}` : `Reject: ${sel.c.title}`} onClose={() => setSel(null)}>
          {sel.mode === 'approve' ? (
            <>
              <Field label="Creator reward in ₹" hint={`Budget is ${inr(sel.c.budgetPaise)}. Your margin is ${inr(sel.c.budgetPaise - rp)} (${Math.round(((sel.c.budgetPaise - rp) / sel.c.budgetPaise) * 100)}%).`}><input className="in" inputMode="decimal" value={reward} onChange={(e) => setReward(e.target.value)} /></Field>
              <div className="grid g2"><Field label="Deadline (days from now)"><input className="in" type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} /></Field>
                <Field label="Minimum delivery %" hint="Below this, the reward is zero."><input className="in" type="number" min={0} max={100} value={pct} onChange={(e) => setPct(e.target.value)} /></Field></div>
              {rp > sel.c.budgetPaise && <div className="err">The reward cannot be more than the budget.</div>}
            </>) : <Field label="Reason shown to the brand"><textarea className="in" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
          <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setSel(null)}>Cancel</button>
            <button className={sel.mode === 'approve' ? 'btn' : 'btn danger'} disabled={busy || (sel.mode === 'reject' ? !reason.trim() : !rp || rp > sel.c.budgetPaise)} onClick={async () => {
              const body = sel.mode === 'approve' ? { decision: 'approve', rewardPaise: rp, deadlineAt: new Date(Date.now() + Number(days) * 86400_000).toISOString(), minDeliveryPct: Number(pct) } : { decision: 'reject', reason };
              if (await run(() => api(`/admin/campaigns/${sel.c.id}/decision`, { body }), sel.mode === 'approve' ? 'Approved. The task is ready to assign.' : 'Rejected. Budget returned.')) { setSel(null); list.reload(); }
            }}>{sel.mode === 'approve' ? 'Approve' : 'Reject'}</button></div>
        </Modal>)}
    </Page>
  );
}
