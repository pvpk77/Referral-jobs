'use client';
import { useSearchParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, errorText } from '@/lib/api';
import { daysLeft, inr, num } from '@/lib/format';
import { useApi, useToast } from '@/lib/hooks';
import { Async, Card, Empty, Field, Icon, Modal, Page, Pill, Progress, Ring } from '@/components/ui';
import { PersonLink } from '@/components/adminbits';

interface Task { minDeliveryPct: number;  id: string; title: string; category: string | null; viewsTarget: number; eligibleViews: number; rewardPaise: number; budgetPaise: number; marginPaise: number; deadlineAt: string; status: string; brand: string | null; brandId: string; creator: string | null; creatorId: string | null }
interface Sug { taskId: string; creatorId: string; creatorName: string; score: number; breakdown: Record<string, number> }
interface User { id: string; name: string; email: string }
const FILTERS = ['active', 'posted', 'target_reached', 'claim_requested', 'approved', 'expired'];
const FILTER_LABEL: Record<string, string> = { posted: 'Waiting for a creator', active: 'Running now', target_reached: 'Target reached', claim_requested: 'Claim sent', approved: 'Approved', expired: 'Expired' };

export default function AdminTasks() {
  const sp = useSearchParams().get('status'); const router = useRouter();
  const status = sp && FILTERS.includes(sp) ? sp : 'active';
  // "Running now" shows both assigned and in-progress tasks.
  const list = useApi<Task[]>(`/admin/tasks?status=${status === 'active' ? 'all' : status}`);
  const sugs = useApi<Sug[]>(status === 'posted' ? '/admin/tasks/suggestions' : null);
  const creators = useApi<User[]>(status === 'posted' ? '/admin/users?role=creator&status=approved' : null);
  const ov = useApi<{ testTools: boolean }>('/admin/overview');
  const [tv, setTv] = useState<Task | null>(null); const [tvN, setTvN] = useState('');
  const [pick, setPick] = useState<Record<string, string>>({});
  const [override, setOverride] = useState<{ t: Task; creatorId: string } | null>(null); const [why, setWhy] = useState('');
  const toast = useToast(); const [busy, setBusy] = useState(false);
  const go = async (t: Task, creatorId: string, ov?: string) => {
    setBusy(true);
    try { await api(`/admin/tasks/${t.id}/assign`, { body: ov ? { creatorId, override: true, reason: ov } : { creatorId } }); toast('Task assigned'); list.reload(); sugs.reload(); window.dispatchEvent(new Event('rj:changed')); return true; }
    catch (e) { if ((e as { code?: string }).code === 'settlement_window' && !ov) setOverride({ t, creatorId }); else toast(errorText(e), true); return false; }
    finally { setBusy(false); }
  };
  return (
    <Page title="Tasks" icon="tasks" tone="work" actions={
      <select className="in sel" aria-label="Show tasks" value={status} onChange={(e) => router.push(`/admin/tasks?status=${e.target.value}`)}>{FILTERS.map((f) => <option key={f} value={f}>{FILTER_LABEL[f]}</option>)}</select>}>
      <Async state={list}>{(all) => {
        const rows = status === 'active' ? all.filter((t) => t.status === 'assigned' || t.status === 'in_progress') : all;
        return rows.length === 0 ? <Card><Empty title={status === 'posted' ? 'Nothing waiting for a creator' : 'No tasks here'} hint={status === 'posted' ? 'Approved campaigns show up here as tasks.' : undefined} /></Card> : (
          <div className="cardlist">{rows.map((t) => {
            const s = sugs.data?.find((x) => x.taskId === t.id);
            const chosen = pick[t.id] ?? s?.creatorId ?? '';
            const dl = daysLeft(t.deadlineAt);
            return (
              <Card key={t.id}><div className="row wrap" style={{ alignItems: 'flex-start', gap: 20 }}>
                <div style={{ flex: '2 1 260px', minWidth: 0 }}>
                  <div className="row" style={{ gap: 8 }}><h2>{t.title}</h2><Pill s={t.status} /></div>
                  <div className="facts" style={{ marginTop: 6 }}>{t.category && <span><Icon n="tag" /> {t.category}</span>}<span><Icon n="clock" /> <b>{dl.text}</b></span><span>{num(t.viewsTarget)} views</span></div>
                  <div className="row wrap" style={{ gap: 20, marginTop: 12 }}>
                    {t.brand && <PersonLink id={t.brandId} role="brand" name={t.brand} sub="Brand" size={32} />}
                    {t.creator && t.creatorId && <PersonLink id={t.creatorId} role="creator" name={t.creator} sub="Creator" size={32} />}
                  </div>
                  {t.status !== 'posted' && <div style={{ marginTop: 12, maxWidth: 300 }}><Progress pct={(t.eligibleViews / t.viewsTarget) * 100} /><small className="mut">{num(t.eligibleViews)} of {num(t.viewsTarget)} counted</small></div>}
                </div>
                <div className="kv2" style={{ flex: '1 1 150px' }}>
                  <div><small>Creator reward</small><b>{inr(t.rewardPaise)}</b></div>
                  <div><small>Brand budget</small><b>{inr(t.budgetPaise)}</b><small>Platform keeps {inr(t.marginPaise)}</small></div>
                </div>
                {ov.data?.testTools && ['assigned', 'in_progress'].includes(t.status) && (
                  <div className="col" style={{ flex: '1 1 220px', minWidth: 200 }}>
                    <small className="mut">Test tools</small>
                    <button className="btn sec" onClick={() => { setTv(t); setTvN(String(Math.ceil(t.viewsTarget * ((t.minDeliveryPct ?? 25) / 100)))); }}>Add test views</button>
                    <button className="btn sec" disabled={busy} onClick={async () => { setBusy(true); try { await api(`/admin/tasks/${t.id}/test-end`, { body: {} }); toast('Deadline ended. A claim is waiting in Claims.'); list.reload(); window.dispatchEvent(new Event('rj:changed')); } catch (e) { toast(errorText(e), true); } finally { setBusy(false); } }}>End deadline now</button>
                  </div>)}
                {t.status === 'posted' && (
                  <div className="col" style={{ flex: '1 1 280px', minWidth: 260 }}>
                    {s && <div className="row" style={{ gap: 10 }}><Ring pct={Math.min(100, s.score)} label={String(Math.round(Math.min(100, s.score)))} /><div><b>Best match: {s.creatorName}</b><small className="mut" title={Object.entries(s.breakdown).map(([k, v]) => `${k} ${Number(v).toFixed(0)}`).join(', ')} style={{ display: 'block' }}>{s.breakdown.brandRequest ? 'Requested by the brand. ' : ''}Score {Math.round(Math.min(100, s.score))} of 100</small></div></div>}
                    <select className="in" value={chosen} onChange={(e) => setPick({ ...pick, [t.id]: e.target.value })} aria-label="Creator"><option value="">Choose a creator</option>{creators.data?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.email})</option>)}</select>
                    <button className="btn" disabled={busy || !chosen} onClick={() => go(t, chosen)}>Assign to this creator</button>
                  </div>)}
              </div></Card>);
          })}</div>); }}
      </Async>
      {tv && (
        <Modal title={`Add test views to ${tv.title}`} onClose={() => setTv(null)}>
          <p style={{ margin: 0 }}>Adds counted views as if real visitors used the creator&apos;s link. Currently {num(tv.eligibleViews)} of {num(tv.viewsTarget)}.</p>
          <div className="presets" role="group" aria-label="Quick amounts">{[25, 50, 100].map((p) => <button type="button" key={p} onClick={() => setTvN(String(Math.ceil((tv.viewsTarget * p) / 100) - tv.eligibleViews))}>{p === 100 ? 'Reach the target' : `Up to ${p}%`}</button>)}</div>
          <Field label="Views to add"><input className="in" type="number" min={1} value={tvN} onChange={(e) => setTvN(e.target.value)} /></Field>
          <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setTv(null)}>Cancel</button>
            <button className="btn" disabled={busy || !(Number(tvN) > 0)} onClick={async () => { setBusy(true); try { const r = await api<{ added: number; targetReached: boolean }>(`/admin/tasks/${tv.id}/test-views`, { body: { count: Number(tvN) } }); toast(`${num(r.added)} views added${r.targetReached ? '. Target reached, the creator can now claim.' : ''}`); setTv(null); list.reload(); window.dispatchEvent(new Event('rj:changed')); } catch (e) { toast(errorText(e), true); } finally { setBusy(false); } }}>Add views</button></div>
        </Modal>)}
      {override && (
        <Modal title="Assign during the payout window" onClose={() => setOverride(null)}>
          <p style={{ margin: 0 }}>New tasks are paused on the 24th and 25th. Give a reason to assign <b>{override.t.title}</b> anyway.</p>
          <Field label="Reason" hint="Saved in the audit log."><input className="in" autoFocus value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
          <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setOverride(null)}>Cancel</button>
            <button className="btn" disabled={busy || !why.trim()} onClick={async () => { if (await go(override.t, override.creatorId, why)) { setOverride(null); setWhy(''); } }}>Assign anyway</button></div>
        </Modal>)}
    </Page>
  );
}
