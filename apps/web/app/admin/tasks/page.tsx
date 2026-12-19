'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date, inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Avatar, Card, Empty, Page, Pill, Progress, Ring, SubTabs, statusLabel } from '@/components/ui';

interface Task { id: string; title: string; category: string | null; viewsTarget: number; eligibleViews: number; rewardPaise: number; budgetPaise: number; marginPaise: number; deadlineAt: string; status: string }
interface Sug { taskId: string; creatorId: string; creatorName: string; score: number; breakdown: Record<string, number> }
interface User { id: string; name: string; email: string }
const FILTERS = ['posted', 'assigned', 'in_progress', 'target_reached', 'claim_requested', 'approved', 'expired'];

export default function AdminTasks() {
  const sp = useSearchParams().get('status');
  const status = sp && FILTERS.includes(sp) ? sp : 'posted';
  const list = useApi<Task[]>(`/admin/tasks?status=${status}`);
  const sugs = useApi<Sug[]>(status === 'posted' ? '/admin/tasks/suggestions' : null);
  const creators = useApi<User[]>(status === 'posted' ? '/admin/users?role=creator&status=approved' : null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const { run, busy } = useAction();
  const assign = async (t: Task, creatorId: string) => {
    let body: Record<string, unknown> = { creatorId };
    for (let attempt = 0; attempt < 2; attempt++) {
      try { await api(`/admin/tasks/${t.id}/assign`, { body }); list.reload(); sugs.reload(); return true; }
      catch (e) {
        const msg = (e as { code?: string }).code;
        if (msg === 'settlement_window' && attempt === 0) { const reason = window.prompt('New tasks are paused on the 24th and 25th. Enter a reason to assign anyway:'); if (!reason) throw e; body = { ...body, override: true, reason }; continue; }
        throw e;
      }
    }
  };
  return (
    <Page title="Tasks" icon="tasks" tone="work" sub="Each task goes to one creator only. The suggestion scores category fit, reliability, profile strength, capacity and past work.">
      <SubTabs label="Task stage" items={FILTERS.map((f) => ({ href: `/admin/tasks?status=${f}`, label: f === 'posted' ? 'To assign' : statusLabel(f), on: status === f }))} />
      <Async state={list}>{(rows) => rows.length === 0 ? <Card><Empty title={status === 'posted' ? 'Nothing waiting to be assigned' : 'No tasks in this state'} hint={status === 'posted' ? 'When you approve a campaign it becomes a task and appears here, ready to assign to one creator.' : 'Tasks move here as they progress.'} action={status === 'posted' ? <Link className="btn sec sm" href="/admin/campaigns">Review campaigns</Link> : undefined} /></Card> : (
        <div className="col">{rows.map((t) => {
          const s = sugs.data?.find((x) => x.taskId === t.id);
          const chosen = pick[t.id] ?? s?.creatorId ?? '';
          return (
            <Card key={t.id}><div className="row wrap" style={{ alignItems: 'flex-start', gap: 20 }}>
              <div style={{ flex: 1, minWidth: 240 }}><h2>{t.title}</h2><div className="mut">{t.category ?? 'General'} · due {date(t.deadlineAt)}</div>
                <div className="row" style={{ marginTop: 8 }}><Pill s={t.status} /><span>{num(t.viewsTarget)} views</span></div>
                {t.status !== 'posted' && <div style={{ marginTop: 10, maxWidth: 260 }}><Progress pct={(t.eligibleViews / t.viewsTarget) * 100} /><small className="mut">{num(t.eligibleViews)} counted</small></div>}</div>
              <div className="col" style={{ gap: 2 }}><span>Reward <b>{inr(t.rewardPaise)}</b></span><span>Budget {inr(t.budgetPaise)}</span><span className="mut">Margin {inr(t.marginPaise)}</span></div>
              {t.status === 'posted' && (
                <div className="col" style={{ minWidth: 280 }}>
                  {s && <div className="row"><Ring pct={s.score} label={String(Math.round(s.score))} /><Avatar role="creator" name={s.creatorName} size={36} /><div><b>Suggested creator: {s.creatorName}</b><small className="mut" style={{ display: 'block' }}>Fit {s.breakdown.categoryFit} · reliability {s.breakdown.reliability} · profile {s.breakdown.profile} · capacity {s.breakdown.capacity}</small></div></div>}
                  <select className="in" value={chosen} onChange={(e) => setPick({ ...pick, [t.id]: e.target.value })} aria-label="Creator"><option value="">Choose a creator</option>{creators.data?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.email})</option>)}</select>
                  <button className="btn" disabled={busy || !chosen} onClick={() => run(() => assign(t, chosen), 'Task assigned')}>Assign</button>
                </div>)}
            </div></Card>);
        })}</div>)}
      </Async>
    </Page>
  );
}
