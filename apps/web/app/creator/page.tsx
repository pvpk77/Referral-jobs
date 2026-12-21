'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date, daysLeft, inr, num, payoutWindow, ordinal } from '@/lib/format';
import { useAction, useApi, useToast, usePayoutDays } from '@/lib/hooks';
import { Clip } from '@/components/Clip';
import { Async, Card, CountUp, Icon, Page, Pill, Progress, Ring, Steps } from '@/components/ui';
import { ChecklistView, completeness, profileChecks, type CreatorProfile } from '@/components/Checklist';

export interface Task {
  taskId: string; title: string; category: string | null; status: string; brand: string | null; imageUrl?: string | null; brief: string | null; destination: string | null;
  viewsTarget: number; eligibleViews: number; progressPct: number; rewardPaise: number; minDeliveryPct: number; deadlineAt: string; link: string | null;
  claim: null | { status: string; rewardPaise: number | null; deliveryPct: number | null; reason: string | null; decidedAt: string | null };
}
interface Earnings { pendingPaise: number; availablePaise: number; inPayoutPaise: number; paidPaise: number; reliabilityScore: number; profileStrength: number }

const RUNNING = ['assigned', 'in_progress', 'claim_requested'];

export default function CreatorHome() {
  const tasks = useApi<Task[]>('/creator/tasks');
  const earn = useApi<Earnings>('/creator/earnings');
  const toast = useToast();
  const { run, busy } = useAction();
  const pd = usePayoutDays();
  const win = payoutWindow(new Date(), pd.startDay, pd.endDay);

  async function copy(t: Task) {
    if (!t.link) return;
    try { await navigator.clipboard.writeText(t.link); toast('Link copied'); } catch { toast('Could not copy. Open the task and select the link.', true); }
  }

  const row = (t: Task) => {
    const dl = daysLeft(t.deadlineAt);
    const ready = t.status === 'target_reached';
    return (
      <article key={t.taskId} className={`card trow${ready ? ' ready' : ''}`}>
        <span className="tc-ic"><Icon n="megaphone" /></span>
        <div className="tr-main">
          <div className="tr-t"><Link href={`/creator/tasks/${t.taskId}`}><h2>{t.title}</h2></Link>{t.status !== 'claim_requested' && !ready && <Pill s={dl.text} tone={dl.tone === 'neutral' ? 'neutral' : dl.tone} />}{t.status === 'claim_requested' && <Pill s="Under review" tone="warn" />}</div>
          <small className="mut">{[t.brand, t.category, `due ${date(t.deadlineAt)}`].filter(Boolean).join(' · ')}</small>
          <div className="tr-bar"><Progress pct={t.progressPct} mark={t.minDeliveryPct} /><small><b>{num(t.eligibleViews)}</b> of {num(t.viewsTarget)} views</small></div>
        </div>
        <div className="tr-side">
          <div className="tr-rw"><small>Reward</small><b>{inr(t.rewardPaise)}</b></div>
          {ready
            ? <button className="btn claimbtn" disabled={busy} onClick={async () => { if (await run(() => api(`/creator/tasks/${t.taskId}/claim`, { body: {} }), 'Reward requested. We will verify the traffic.')) { tasks.reload(); earn.reload(); } }}><Icon n="star" />Claim reward</button>
            : t.status === 'claim_requested'
              ? <Link className="btn sec" href={`/creator/tasks/${t.taskId}`}>View</Link>
              : <div className="row" style={{ gap: 8 }}><button className="btn" onClick={() => copy(t)}><Icon n="copy" />Copy link</button><Link className="btn sec" href={`/creator/tasks/${t.taskId}`}>Share</Link></div>}
        </div>
      </article>
    );
  };

  return (
    <Page title="My tasks" icon="tasks" tone="creator">
      <Async state={earn} sk="block">{(e) => (
        <section className="card hero t-creator" aria-label="Your earnings">
          <div className="hero-top">
            <div><span className="lbl">Ready to withdraw</span><div className="big"><CountUp value={e.availablePaise} format={inr} step={100} /></div></div>
            <div className="col" style={{ alignItems: 'flex-end', gap: 10 }}>
              <span className={`chipnote${win.open ? ' open' : ''}`}><Icon n="clock" />{win.open ? 'Withdrawals are open today' : `Withdrawals open ${date(win.on)}, in ${win.days} ${win.days === 1 ? 'day' : 'days'}`}</span>
              <div className="hero-act">
                {e.availablePaise > 0 && win.open && <Link className="btn w" href="/creator/payouts">Withdraw now</Link>}
                <Link className={e.availablePaise > 0 && win.open ? 'btn ghost' : 'btn w'} href="/creator/earnings">See earnings</Link>
              </div>
            </div>
          </div>
          <div className="minis">
            <div className="mini"><small>Being earned on tasks</small><b>{inr(e.pendingPaise)}</b></div>
            <div className="mini"><small>With the payments team</small><b>{inr(e.inPayoutPaise)}</b></div>
            <div className="mini"><small>Paid to you so far</small><b>{inr(e.paidPaise)}</b></div>
          </div>
        </section>)}
      </Async>
      <Async state={tasks} sk="cards">{(rows) => {
        if (rows.length === 0) return <FirstTask />;
        const ready = rows.filter((t) => t.status === 'target_reached');
        const running = rows.filter((t) => RUNNING.includes(t.status));
        const done = rows.filter((t) => !ready.includes(t) && !running.includes(t));
        return (
          <>
            {ready.length > 0 && <><div className="band t-work"><Icon n="star" />Ready to claim ({ready.length})</div><div className="stack">{ready.map(row)}</div></>}
            {running.length > 0 && <><div className="band t-creator"><Icon n="tasks" />In progress ({running.length})</div><div className="stack">{running.map(row)}</div></>}
            {ready.length + running.length === 0 && <Card><div className="mut">No open tasks right now. New ones are assigned by our team.</div></Card>}
            {done.length > 0 && (
              <>
                <div className="band t-plain"><Icon n="check" />Finished ({done.length})</div>
                <Card className="pad0"><div className="tw"><table className="tbl">
                  <thead><tr><th>Task</th><th>Outcome</th><th className="hm">Delivered</th><th className="right">You earned</th></tr></thead>
                  <tbody>{done.map((t) => {
                    const paid = t.status === 'approved' && (t.claim?.rewardPaise ?? t.rewardPaise) > 0;
                    const under = t.status === 'approved' && !paid;
                    return (
                      <tr key={t.taskId} className="go"><td><Link href={`/creator/tasks/${t.taskId}`} className="strong">{t.title}</Link><div><small className="mut">{t.brand ?? t.category ?? ''}</small></div></td>
                        <td><Pill tone={under ? 'warn' : undefined} s={under ? 'Below minimum' : paid ? 'approved' : t.status === 'rejected' ? 'rejected' : t.status === 'expired' || t.status === 'failed' ? 'expired' : t.status} />{!paid && <div><small className="mut">{under ? `Delivered ${t.claim?.deliveryPct ?? 0}%, under the ${t.minDeliveryPct}% minimum` : t.claim?.reason ?? (t.status === 'expired' ? `Ended below the ${t.minDeliveryPct}% minimum` : '')}</small></div>}</td>
                        <td className="hm">{t.claim?.deliveryPct ?? t.progressPct}%</td>
                        <td className="right strong">{paid ? inr(t.claim?.rewardPaise ?? t.rewardPaise) : '₹0'}</td></tr>);
                  })}</tbody></table></div></Card>
              </>)}
          </>);
      }}</Async>
      <Standing earn={earn.data ?? undefined} />
    </Page>
  );
}

function FirstTask() {
  const pd = usePayoutDays();
  const prof = useApi<CreatorProfile>('/me/profile');
  const pay = useApi<unknown>('/me/payout-details');
  const checks = prof.data ? profileChecks(prof.data, !!pay.data) : [];
  return (
    <Card title="Your first task is on its way">
      <div className="col" style={{ gap: 20 }}>
        <div className="explain"><Clip name="creator-explainer" label="How it works: share your link, real views fill the bar, coins go to your wallet" className="tall" /><div className="explain-steps">
        <Steps tone="creator" items={[
          { label: 'We assign a task', note: 'Matched to your profile', state: 'now' },
          { label: 'Share your link', note: 'Post it where your audience is', state: 'todo' },
          { label: 'Views fill the bar', note: 'Only real visitors count', state: 'todo' },
          { label: 'Claim your reward', note: `Withdraw on the ${ordinal(pd.startDay)}${pd.endDay !== pd.startDay ? ` to ${ordinal(pd.endDay)}` : ''}`, state: 'todo' },
        ]} /></div></div>
        {checks.length > 0 && (
          <div className="firstcheck">
            <div className="row" style={{ gap: 14 }}><Ring pct={completeness(checks)} /><div><b>Complete your profile to get matched sooner</b><div className="mut">{checks.filter((c) => !c.done).length} steps left</div></div></div>
            <ChecklistView checks={checks} />
          </div>)}
      </div>
    </Card>
  );
}

function Standing({ earn }: { earn?: Earnings }) {
  if (!earn) return null;
  return (
    <Card title="Your standing">
      <div className="grid g2">
        <div className="stand">
          <div className="row"><Ring pct={earn.reliabilityScore} /><div><b>Reliability</b><div className="mut">Higher scores get new tasks first.</div></div></div>
          <ul className="how"><li><b>+3</b> every time you hit the full target</li><li><b>−5</b> for a partial delivery</li><li><b>−10</b> for finishing below the minimum</li><li><b>−15</b> when traffic is found to be invalid</li></ul>
        </div>
        <div className="stand">
          <div className="row"><Ring pct={earn.profileStrength} /><div><b>Profile strength</b><div className="mut">Set by our team after checking your channels.</div></div></div>
          <ul className="how"><li>Link channels we can open and verify</li><li>Keep follower counts and average views current</li><li>Add your topics and audience so tasks match</li></ul>
          <Link href="/creator/profile" className="strong" style={{ color: 'var(--cr)' }}>Update your profile</Link>
        </div>
      </div>
    </Card>
  );
}
