'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date, daysLeft, inr, num, payoutWindow } from '@/lib/format';
import { useAction, useApi, useToast } from '@/lib/hooks';
import { Async, Card, Icon, Page, Pill, Progress, Ring, Steps, type StepItem } from '@/components/ui';

interface Task { taskId: string; title: string; category: string | null; status: string; viewsTarget: number; eligibleViews: number; progressPct: number; rewardPaise: number; minDeliveryPct: number; deadlineAt: string; link: string | null }
interface Earnings { pendingPaise: number; availablePaise: number; inPayoutPaise: number; paidPaise: number; reliabilityScore: number; profileStrength: number }

const STAGES = ['Assigned', 'Sharing', 'Target reached', 'Claimed', 'Credited'];
const AT: Record<string, number> = { assigned: 0, in_progress: 1, target_reached: 2, claim_requested: 3, approved: 4 };
const stages = (status: string): StepItem[] => STAGES.map((label, i) => {
  const at = AT[status];
  return { label, state: at === undefined ? 'todo' : i < at || (at === 4 && i === 4) ? 'done' : i === at ? 'now' : 'todo' };
});
const RUNNING = ['assigned', 'in_progress', 'claim_requested'];

export default function CreatorHome() {
  const tasks = useApi<Task[]>('/creator/tasks');
  const earn = useApi<Earnings>('/creator/earnings');
  const toast = useToast();
  const { run, busy } = useAction();
  const [copied, setCopied] = useState<string | null>(null);
  const win = payoutWindow();

  async function copy(t: Task) {
    if (!t.link) return;
    try { await navigator.clipboard.writeText(t.link); setCopied(t.taskId); setTimeout(() => setCopied(null), 2000); toast('Link copied. Share it where your audience is.'); }
    catch { toast('Could not copy. Select the link and copy it by hand.', true); }
  }

  const card = (t: Task) => {
    const live = ['assigned', 'in_progress', 'target_reached', 'claim_requested'].includes(t.status);
    const dl = daysLeft(t.deadlineAt);
    return (
      <article key={t.taskId} className={`card tcard${t.status === 'target_reached' ? ' ready' : ''}`}>
        <div className="tc-h">
          <span className="tc-ic"><Icon n="megaphone" /></span>
          <div style={{ flex: 1, minWidth: 0 }}><h2>{t.title}</h2><small className="mut">{t.category ?? 'General'} · due {date(t.deadlineAt)}</small></div>
          <div className="tc-pills">{live && t.status !== 'claim_requested' && <Pill s={dl.text} tone={dl.tone === 'neutral' ? 'neutral' : dl.tone} />}<Pill s={t.status} /></div>
        </div>
        <div>
          <div className="tc-views"><b>{num(t.eligibleViews)}</b><span className="mut">of {num(t.viewsTarget)} views counted</span><span className="pct">{t.progressPct}%</span></div>
          <div style={{ marginTop: 10 }}><Progress pct={t.progressPct} mark={t.minDeliveryPct} /></div>
        </div>
        <div className="tc-rw"><Icon n="wallet" /><div><small>Your reward</small><b>{inr(t.rewardPaise)}</b></div><small style={{ marginLeft: 'auto', maxWidth: 220, textAlign: 'right' }}>Reach {t.minDeliveryPct}% to earn a share. Hit 100% for all of it. Below {t.minDeliveryPct}%, nothing.</small></div>
        {AT[t.status] !== undefined && <Steps small tone="creator" items={stages(t.status)} />}
        {live && t.link && t.status !== 'claim_requested' && (
          <div>
            <small className="mut">Your personal link. Every counted visit comes from this.</small>
            <div className="linkrow" style={{ marginTop: 6 }}><input className="in" readOnly value={t.link} onFocus={(e) => e.currentTarget.select()} aria-label="Your link" /><button className="btn sec" onClick={() => copy(t)}><Icon n={copied === t.taskId ? 'check' : 'copy'} />{copied === t.taskId ? 'Copied' : 'Copy link'}</button></div>
          </div>)}
        {t.status === 'target_reached' && <button className="btn claimbtn" disabled={busy} onClick={async () => { if (await run(() => api(`/creator/tasks/${t.taskId}/claim`, { body: {} }), 'Reward requested. We will verify the traffic.')) { tasks.reload(); earn.reload(); } }}><Icon n="star" />Target reached. Claim your {inr(t.rewardPaise)}</button>}
        {t.status === 'claim_requested' && <div className="note info">We are checking your traffic. You will be paid into your wallet once it is approved, usually within a day or two.</div>}
        {t.status === 'approved' && <div className="note info">Approved. {inr(t.rewardPaise)} is in your wallet. You can withdraw on the 24th or 25th.</div>}
        {t.status === 'rejected' && <div className="note bad">This claim was not approved. Raise a support ticket if you think this is a mistake.</div>}
      </article>
    );
  };

  return (
    <Page title="My tasks" icon="tasks" tone="creator" sub="Share your link. Views fill the bar. When it reaches the target, claim your reward.">
      <Async state={earn}>{(e) => (
        <section className="card hero t-creator" aria-label="Your earnings">
          <div className="hero-top">
            <div><span className="lbl">Ready to withdraw</span><div className="big">{inr(e.availablePaise)}</div></div>
            <div className="col" style={{ alignItems: 'flex-end', gap: 10 }}>
              <span className={`chipnote${win.open ? ' open' : ''}`}><Icon n="clock" />{win.open ? 'Withdrawals are open today' : `Withdrawals open ${date(win.on)}, in ${win.days} ${win.days === 1 ? 'day' : 'days'}`}</span>
              <div className="hero-act"><Link className="btn w" href="/creator/payouts">{win.open ? 'Withdraw now' : 'Payout details'}</Link></div>
            </div>
          </div>
          <div className="minis">
            <div className="mini"><small>Being earned on tasks</small><b>{inr(e.pendingPaise)}</b></div>
            <div className="mini"><small>With the payments team</small><b>{inr(e.inPayoutPaise)}</b></div>
            <div className="mini"><small>Paid to you so far</small><b>{inr(e.paidPaise)}</b></div>
          </div>
        </section>)}
      </Async>
      <Async state={tasks}>{(rows) => {
        if (rows.length === 0) return (
          <Card title="How your first task works">
            <div className="col" style={{ gap: 20 }}>
              <Steps tone="creator" items={[
                { label: 'We assign a task', note: 'Matched to your profile', state: 'now' },
                { label: 'Share your link', note: 'Post it where your audience is', state: 'todo' },
                { label: 'Views fill the bar', note: 'Only real visitors count', state: 'todo' },
                { label: 'Claim your reward', note: 'Paid on the 25th', state: 'todo' },
              ]} />
              <div className="tip"><Icon n="flag" /><span>No tasks yet. A complete profile with your channels and followers helps us match you faster. <Link href="/creator/profile" className="strong" style={{ color: 'var(--cr)' }}>Check your profile</Link></span></div>
            </div>
          </Card>);
        const ready = rows.filter((t) => t.status === 'target_reached');
        const running = rows.filter((t) => RUNNING.includes(t.status));
        const done = rows.filter((t) => !ready.includes(t) && !running.includes(t));
        return (
          <>
            {ready.length > 0 && <><div className="band t-work"><Icon n="star" />Ready to claim ({ready.length})</div><div className="grid g2">{ready.map(card)}</div></>}
            {running.length > 0 && <><div className="band t-creator"><Icon n="tasks" />In progress ({running.length})</div><div className="grid g2">{running.map(card)}</div></>}
            {done.length > 0 && <><div className="band t-plain"><Icon n="check" />Finished ({done.length})</div><div className="grid g2">{done.map(card)}</div></>}
          </>);
      }}</Async>
      <Async state={earn}>{(e) => (
        <Card title="Your standing">
          <div className="grid g2">
            <div className="row"><Ring pct={e.reliabilityScore} /><div><b>Reliability</b><div className="mut">Finish tasks on time to raise it. Higher scores get better tasks first. Missing a target lowers it.</div></div></div>
            <div className="row"><Ring pct={e.profileStrength} /><div><b>Profile strength</b><div className="mut">Set by our team after checking your channels. Keep your channels and followers up to date.</div></div></div>
          </div>
        </Card>)}
      </Async>
    </Page>
  );
}
