'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { api, errorText } from '@/lib/api';
import { compact, daysLeft, inr, num } from '@/lib/format';
import { useApi, useToast } from '@/lib/hooks';
import { Avatar, Empty, Icon, Meter, Page, Pill, Skeleton } from '@/components/ui';
import type { ListUser } from '@/components/people';
import { AdminPostViews } from '@/components/PostViews';
import { Donut, Pipeline, Section, SplitBar, Traffic, Workspace, useSelected, type Stage } from '@/components/work';

interface Task { minDeliveryPct: number; id: string; title: string; category: string | null; viewsTarget: number; eligibleViews: number; rewardPaise: number; budgetPaise: number; marginPaise: number; deadlineAt: string; status: string; brand: string | null; brandId: string; creator: string | null; creatorId: string | null }
interface Sug { taskId: string; creatorId: string; creatorName: string; score: number; breakdown: Record<string, number> }

const STAGES: [string, string, Stage['tone']][] = [['reports', 'View counts to check', 'money'], ['posted', 'Waiting for a creator', 'warn'], ['running', 'Running', 'info'], ['target_reached', 'Target reached', 'ok'], ['claim_requested', 'Claim sent', 'money'], ['approved', 'Done', 'ok'], ['expired', 'Expired', 'bad']];
const stageOf = (s: string) => (s === 'assigned' || s === 'in_progress' ? 'running' : s);
const pctOf = (t: Task) => Math.min(100, (Number(t.eligibleViews) / Math.max(1, t.viewsTarget)) * 100);

function TaskCard({ t, on, onOpen, sug, people, reported }: { t: Task; on: boolean; onOpen: () => void; sug?: Sug; people: Map<string, ListUser>; reported?: boolean }) {
  const dl = daysLeft(t.deadlineAt);
  const live = ['assigned', 'in_progress'].includes(t.status);
  const cr = t.creatorId ? people.get(t.creatorId) : undefined;
  return (
    <button className={`wcard${on ? ' on' : ''}`} onClick={onOpen} aria-pressed={on}>
      <span className="w-row" style={{ justifyContent: 'space-between' }}>
        <span className="avpair"><Avatar role="brand" name={t.brand ?? 'Brand'} size={34} />{t.creator && <Avatar role="creator" name={t.creator} size={34} src={cr?.avatarUrl} />}</span>
        <span className="row" style={{ gap: 6 }}>{reported && <span className="badge warn"><Icon n="eye" />Views sent</span>}<Pill s={t.status} /></span>
      </span>
      <span><span className="w-title">{t.title}</span><span className="w-sub" style={{ marginTop: 4 }}>{t.brand}{t.creator ? <><Icon n="arrow" />{t.creator}</> : null}</span></span>
      {t.status === 'posted' ? (
        <span className="w-foot" style={{ borderTop: '1px solid var(--line-2)', paddingTop: 10 }}>
          {sug ? <span className="match"><Avatar role="creator" name={sug.creatorName} size={22} src={people.get(sug.creatorId)?.avatarUrl} />Best match {sug.creatorName}</span> : <span>No suggestion yet</span>}
          <b style={{ color: 'var(--ink)' }}>{inr(t.rewardPaise)}</b>
        </span>
      ) : (
        <span className="tk-mid">
          <Donut pct={pctOf(t)} size={54} />
          <span className="tk-v"><b>{num(Number(t.eligibleViews))}</b><small>of {num(t.viewsTarget)} views</small></span>
          <span className="col" style={{ alignItems: 'flex-end', gap: 2 }}>
            <b style={{ fontVariantNumeric: 'tabular-nums' }}>{inr(t.rewardPaise)}</b>
            {live ? <span className={`due${dl.tone === 'warn' ? ' soon' : dl.tone === 'bad' ? ' over' : ''}`}><Icon n="clock" />{dl.text}</span> : <small className="mut">Reward</small>}
          </span>
        </span>)}
    </button>
  );
}

function TaskDetail({ t, sug, people, testTools, onChanged }: { t: Task; sug?: Sug; people: ListUser[]; testTools: boolean; onChanged: () => void }) {
  const toast = useToast(); const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState(sug?.creatorId ?? ''); const [q, setQ] = useState('');
  const [why, setWhy] = useState(''); const [needWhy, setNeedWhy] = useState(false);
  const [add, setAdd] = useState('');
  const dl = daysLeft(t.deadlineAt); const live = ['assigned', 'in_progress'].includes(t.status);
  const byId = new Map(people.map((p) => [p.id, p]));
  const cr = t.creatorId ? byId.get(t.creatorId) : undefined;
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast(ok); onChanged(); window.dispatchEvent(new Event('rj:changed')); return true; }
    catch (e) { if ((e as { code?: string }).code === 'settlement_window') setNeedWhy(true); else toast(errorText(e), true); return false; }
    finally { setBusy(false); }
  };
  const assign = () => act(() => api(`/admin/tasks/${t.id}/assign`, { body: needWhy ? { creatorId: chosen, override: true, reason: why } : { creatorId: chosen } }), 'Task assigned');
  const needle = q.trim().toLowerCase();
  const list = people.filter((p) => p.status === 'approved' && (!needle || `${p.name} ${p.city ?? ''} ${p.niches.join(' ')}`.toLowerCase().includes(needle)))
    .sort((a, b) => Number(b.id === sug?.creatorId) - Number(a.id === sug?.creatorId) || (b.reliability ?? 0) - (a.reliability ?? 0)).slice(0, 30);
  return (
    <div className="ws"><div className="ws-in">
      <div className="ws-head">
        <h2>{t.title}</h2>
        <div className="row wrap" style={{ gap: 8 }}><Pill s={t.status} />{t.category && <span className="badge">{t.category}</span>}<span className={`due${dl.tone === 'warn' ? ' soon' : dl.tone === 'bad' ? ' over' : ''}`}><Icon n="clock" />{live || t.status === 'posted' ? dl.text : `Deadline ${new Date(t.deadlineAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}</span></div>
      </div>
      <div className="people2">
        <Link className="pbox" href={`/admin/brands?p=${t.brandId}`}><Avatar role="brand" name={t.brand ?? 'Brand'} size={40} /><span><b>{t.brand}</b><small>Brand</small></span></Link>
        {t.creatorId ? <Link className="pbox" href={`/admin/creators?p=${t.creatorId}`}><Avatar role="creator" name={t.creator ?? ''} size={40} src={cr?.avatarUrl} /><span><b>{t.creator}</b><small>{cr ? `${compact(cr.followers)} followers, reliability ${cr.reliability ?? '—'}` : 'Creator'}</small></span></Link>
          : <div className="pbox" style={{ borderStyle: 'dashed' }}><span><b>No creator yet</b><small>Pick one below</small></span></div>}
      </div>
      <div className="ws-grid">
        <div className="ws-col">
          {t.status !== 'posted' && (
            <Section title="Progress">
              <div className="ws-box"><div className="tk-mid"><Donut pct={pctOf(t)} size={88} /><div className="bigfigs" style={{ flex: 1, gridTemplateColumns: '1fr 1fr' }}><div><b>{num(Number(t.eligibleViews))}</b><small>of {num(t.viewsTarget)} views</small></div><div><b>{t.minDeliveryPct ?? 30}%</b><small>Minimum to be paid</small></div></div></div></div>
            </Section>)}
          <Section title="Money">
            <div className="ws-box"><SplitBar parts={[{ label: 'Creator reward', value: t.rewardPaise, tone: 'cr', text: inr(t.rewardPaise) }, { label: 'Platform keeps', value: t.marginPaise, tone: 'pl', text: inr(t.marginPaise) }]} /><small className="mut" style={{ display: 'block', marginTop: 8 }}>Brand offer {inr(t.budgetPaise)}. Both scale with the views delivered.</small></div>
          </Section>
          {t.status !== 'posted' && <Section title="Views from the creator's post"><AdminPostViews taskId={t.id} canEdit={['assigned', 'in_progress', 'target_reached', 'claim_requested'].includes(t.status)} onChanged={onChanged} /></Section>}
          {t.status !== 'posted' && <Section title="Traffic through the link"><Traffic taskId={t.id} /></Section>}
        </div>
        <div className="ws-col">
          {t.status === 'posted' && (
            <Section title="Assign a creator">
              <div className="decide"><div className="decide-in">
                {sug && <div className="warnline" style={{ background: 'var(--em-5)', color: 'var(--em-1)' }}><Icon n="star" /><span><b>Best match: {sug.creatorName}</b>, score {Math.round(Math.min(100, sug.score))} of 100{sug.breakdown.brandRequest ? '. The brand asked for them.' : '.'}</span></div>}
                <label className="psearch" style={{ width: '100%' }}><Icon n="search" /><input placeholder="Search creators" aria-label="Search creators" value={q} onChange={(e) => setQ(e.target.value)} /></label>
                <div className="pick-list" role="listbox" aria-label="Creators">{list.map((p) => (
                  <button key={p.id} role="option" aria-selected={chosen === p.id} className={`pick-row${chosen === p.id ? ' on' : ''}`} onClick={() => setChosen(p.id)}>
                    <Avatar role="creator" name={p.name} size={36} src={p.avatarUrl} />
                    <span><b>{p.name}</b><small>{[p.city, p.niches.slice(0, 2).join(', '), `${compact(p.followers)} followers`].filter(Boolean).join(', ')}</small></span>
                    {p.id === sug?.creatorId ? <span className="sc">Best</span> : <span className="sc" style={{ color: 'var(--mut)' }}>{p.reliability ?? '—'}</span>}
                  </button>))}</div>
                {needWhy && <label><span className="lbl2">Payouts run today, so new tasks are paused. Reason to assign anyway</span><input className="in" autoFocus value={why} onChange={(e) => setWhy(e.target.value)} /></label>}
                <button className="btn bigbtn" disabled={busy || !chosen || (needWhy && !why.trim())} onClick={assign}><Icon n="check" />{chosen ? `Assign to ${byId.get(chosen)?.name ?? 'this creator'}` : 'Choose a creator'}</button>
              </div></div>
            </Section>)}
          {testTools && live && (
            <Section title="Test tools">
              <div className="decide"><div className="decide-in">
                <div><span className="lbl2">Add counted views</span><div className="chipsel">{[25, 50, 100].map((p) => { const n = Math.max(1, Math.ceil((t.viewsTarget * p) / 100) - Number(t.eligibleViews)); return <button key={p} onClick={() => setAdd(String(n))}>{p === 100 ? 'Reach the target' : `Up to ${p}%`}</button>; })}</div>
                  <div className="row" style={{ marginTop: 8 }}><input className="in" type="number" min={1} placeholder="Views" aria-label="Views to add" value={add} onChange={(e) => setAdd(e.target.value)} /><button className="btn sec" disabled={busy || !(Number(add) > 0)} onClick={async () => { if (await act(() => api(`/admin/tasks/${t.id}/test-views`, { body: { count: Number(add) } }), `${num(Number(add))} views added`)) setAdd(''); }}>Add</button></div></div>
                <button className="btn sec" disabled={busy} onClick={() => act(() => api(`/admin/tasks/${t.id}/test-end`, { body: {} }), 'Deadline ended. A claim is waiting in Claims.')}><Icon n="clock" />End deadline now</button>
                <small className="mut">Only on staging. Real views come from the creator&apos;s link.</small>
              </div></div>
            </Section>)}
          {t.status === 'claim_requested' && <Link className="btn bigbtn" href="/admin/claims"><Icon n="shield" />Review the claim</Link>}
          {cr && t.status !== 'posted' && (
            <Section title="Creator">
              <div className="ws-box"><div className="track"><span className="mut" style={{ fontSize: 13 }}>Reliability</span><Meter pct={cr.reliability ?? 0} /><b>{cr.reliability ?? '—'}</b></div>
                <div className="bigfigs" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 12 }}><div><b style={{ fontSize: 20 }}>{num(cr.allTasks)}</b><small>Tasks taken</small></div><div><b style={{ fontSize: 20 }}>{inr(cr.earnedPaise)}</b><small>Earned</small></div></div></div>
            </Section>)}
        </div>
      </div>
    </div></div>
  );
}

export default function AdminTasks() {
  const open_ = useApi<Task[]>('/admin/tasks?status=all');
  const done = useApi<Task[]>('/admin/tasks?status=approved');
  const expired = useApi<Task[]>('/admin/tasks?status=expired');
  const sugs = useApi<Sug[]>('/admin/tasks/suggestions');
  const reps = useApi<{ taskId: string; views: number }[]>('/admin/view-reports');
  const repIds = useMemo(() => new Set((reps.data ?? []).map((r) => r.taskId)), [reps.data]);
  const creators = useApi<ListUser[]>('/admin/users?role=creator&status=approved');
  const ov = useApi<{ testTools: boolean }>('/admin/overview');
  const [open, setOpen] = useSelected();
  const all = useMemo(() => [...(open_.data ?? []), ...(done.data ?? []), ...(expired.data ?? [])], [open_.data, done.data, expired.data]);
  const people = useMemo(() => new Map((creators.data ?? []).map((p) => [p.id, p])), [creators.data]);
  const openTask = all.find((t) => t.id === open);
  const initial = useSearchParams().get('status');
  const [stage, setStage] = useState<string>(initial && STAGES.some(([k]) => k === initial) ? initial : 'running');
  const inStage = (t: Task, k: string) => (k === 'reports' ? repIds.has(t.id) : stageOf(t.status) === k);
  const shown = openTask && !(stage === 'reports' && repIds.has(openTask.id)) ? stageOf(openTask.status) : stage;
  const rows = all.filter((t) => inStage(t, shown));
  const count = (k: string) => (open_.data && done.data && expired.data && (k !== 'reports' || reps.data) ? all.filter((t) => inStage(t, k)).length : null);
  const stages: Stage[] = STAGES.filter(([k]) => k !== 'reports' || repIds.size > 0 || stage === 'reports').map(([k, l, tone]) => {
    const ts = all.filter((t) => inStage(t, k));
    const sub = k === 'running' ? `${num(ts.reduce((a, t) => a + Number(t.eligibleViews), 0))} views so far` : k === 'posted' ? `${inr(ts.reduce((a, t) => a + t.rewardPaise, 0))} in rewards` : k === 'claim_requested' ? 'Check in Claims' : k === 'reports' ? 'Sent by creators' : undefined;
    return { key: k, label: l, count: count(k), sub, tone };
  });
  const reload = () => { open_.reload(); done.reload(); expired.reload(); sugs.reload(); reps.reload(); };
  return (
    <Page title="Tasks" icon="tasks" tone="work">
      <Pipeline label="Task stages" stages={stages} value={shown} onChange={(k) => { setStage(k); setOpen(null); }} />
      <Workspace open={!!openTask} onClose={() => setOpen(null)}
        empty={open_.data && rows.length === 0 ? <div className="pempty"><Empty art={shown === 'posted' ? 'all-caught-up' : 'empty-tasks'} title={shown === 'posted' ? 'Nothing waiting for a creator' : 'No tasks here'} hint={shown === 'posted' ? 'Approved campaigns show up here as tasks.' : undefined} /></div> : undefined}
        list={!open_.data ? <Skeleton kind="cards" n={4} /> : rows.map((t) => <TaskCard key={t.id} t={t} reported={repIds.has(t.id)} on={open === t.id} onOpen={() => setOpen(open === t.id ? null : t.id)} sug={sugs.data?.find((s) => s.taskId === t.id)} people={people} />)}
        detail={openTask ? <TaskDetail key={openTask.id} t={openTask} sug={sugs.data?.find((s) => s.taskId === openTask.id)} people={creators.data ?? []} testTools={!!ov.data?.testTools} onChanged={reload} /> : null} />
    </Page>
  );
}
