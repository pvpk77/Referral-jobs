'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date, inr, num } from '@/lib/format';
import { useAction, useApi, useToast } from '@/lib/hooks';
import { Async, Card, Empty, Icon, Page, Pill, Progress, Ring, Stat } from '@/components/ui';

interface Task { taskId: string; title: string; category: string | null; status: string; viewsTarget: number; eligibleViews: number; progressPct: number; rewardPaise: number; minDeliveryPct: number; deadlineAt: string; link: string | null }
interface Earnings { pendingPaise: number; availablePaise: number; inPayoutPaise: number; paidPaise: number; reliabilityScore: number; profileStrength: number }

export default function CreatorHome() {
  const tasks = useApi<Task[]>('/creator/tasks');
  const earn = useApi<Earnings>('/creator/earnings');
  const toast = useToast();
  const { run, busy } = useAction();
  const [copied, setCopied] = useState<string | null>(null);

  async function copy(t: Task) {
    if (!t.link) return;
    try { await navigator.clipboard.writeText(t.link); setCopied(t.taskId); setTimeout(() => setCopied(null), 2000); toast('Link copied'); }
    catch { toast('Could not copy. Select the link and copy it by hand.', true); }
  }
  const active = (s: string) => ['assigned', 'in_progress', 'target_reached', 'claim_requested'].includes(s);

  return (
    <Page title="My tasks" icon="tasks" tone="creator" sub="Share your link. Views fill the bar. When it reaches the target, ask for your reward.">
      <Async state={earn}>{(e) => (
        <div className="grid g4">
          <Stat tone="work" icon="clock" label="Being earned" value={inr(e.pendingPaise)} note="on tasks in progress" />
          <Stat tone="money" icon="wallet" label="Available" value={inr(e.availablePaise)} note="approved, ready to withdraw" />
          <Stat tone="creator" icon="bank" label="With payments team" value={inr(e.inPayoutPaise)} note="payout requested" />
          <Stat tone="money" icon="check" label="Paid to you" value={inr(e.paidPaise)} note="all time" />
        </div>)}
      </Async>
      <Async state={tasks}>{(rows) => rows.length === 0
        ? <Card><Empty title="No tasks assigned yet" hint="Our team assigns tasks that match your profile. You will see them here as soon as they are ready." /></Card>
        : <div className="grid g2">{rows.map((t) => (
          <Card key={t.taskId}>
            <div className="col">
              <div className="row"><div style={{ flex: 1 }}><h2>{t.title}</h2><small className="mut">{t.category ?? 'General'} · due {date(t.deadlineAt)}</small></div><Pill s={t.status} /></div>
              <div className="row" style={{ alignItems: 'flex-end' }}><div style={{ flex: 1 }}><div className="row" style={{ marginBottom: 6 }}><b>{num(t.eligibleViews)}</b><span className="mut">of {num(t.viewsTarget)} views</span><div className="sp" /><b>{t.progressPct}%</b></div><Progress pct={t.progressPct} mark={t.minDeliveryPct} /></div></div>
              <div className="row"><span className="mut">Reward</span><div className="sp" /><b style={{ fontSize: 18 }}>{inr(t.rewardPaise)}</b></div>
              {active(t.status) && <small className="mut">Reaching {t.minDeliveryPct}% earns a share of the reward. Below that it is zero.</small>}
              {active(t.status) && t.link && (
                <div className="row"><input className="in" readOnly value={t.link} onFocus={(e) => e.currentTarget.select()} aria-label="Your link" /><button className="btn sec" onClick={() => copy(t)}><Icon n={copied === t.taskId ? 'check' : 'copy'} />{copied === t.taskId ? 'Copied' : 'Copy'}</button></div>)}
              {t.status === 'target_reached' && <button className="btn" disabled={busy} onClick={async () => { if (await run(() => api(`/creator/tasks/${t.taskId}/claim`, { body: {} }), 'Reward requested. We will verify the traffic.')) { tasks.reload(); earn.reload(); } }}>Claim reward</button>}
              {t.status === 'claim_requested' && <div className="note info">We are verifying your traffic. You will be paid once it is approved.</div>}
              {t.status === 'approved' && <div className="note info">Approved. The reward is in your wallet.</div>}
              {t.status === 'rejected' && <div className="note bad">This claim was not approved. Contact support if you think this is a mistake.</div>}
            </div>
          </Card>))}</div>}
      </Async>
      <Async state={earn}>{(e) => (
        <Card title="Your standing"><div className="row wrap" style={{ gap: 32 }}>
          <div className="row"><Ring pct={e.reliabilityScore} /><div><b>Reliability</b><div className="mut">Higher scores get better tasks first.</div></div></div>
          <div className="row"><Ring pct={e.profileStrength} /><div><b>Profile strength</b><div className="mut">Set by our team after checking your channels.</div></div></div>
        </div></Card>)}
      </Async>
    </Page>
  );
}
