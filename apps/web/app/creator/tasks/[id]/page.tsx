'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { date, daysLeft, inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { ArtImg, Async, Card, Icon, Img, Page, Pill, Progress, Stat, Steps, type StepItem } from '@/components/ui';
import { ShareTools } from '@/components/Share';
import { BarChart } from '@/components/adminbits';
import type { Task } from '../../page';

interface Stats { clicks: number; totalViews: number; eligibleViews: number; byDay: { day: string; clicks: number; eligible: number }[]; reasons: Record<string, number> }

const STAGES = ['Assigned', 'Sharing', 'Target reached', 'Claimed', 'Credited'];
const AT: Record<string, number> = { assigned: 0, in_progress: 1, target_reached: 2, claim_requested: 3, approved: 4 };
const stages = (status: string): StepItem[] => STAGES.map((label, i) => {
  const at = AT[status];
  return { label, state: at === undefined ? 'todo' : i < at || (at === 4 && i === 4) ? 'done' : i === at ? 'now' : 'todo' };
});
const WHY: Record<string, string> = { duplicate: 'Same visitor again today', bot: 'Bots and crawlers', geo: 'Outside the allowed countries', closed: 'After the task closed', target_met: 'After the target was met' };

export default function TaskDetail() {
  const id = String(useParams().id);
  const d = useApi<{ task: Task; stats: Stats }>(`/creator/tasks/${id}`);
  const { run, busy } = useAction();
  return (
    <Page title="Task" icon="megaphone" tone="creator" actions={<Link className="btn sec" href="/creator">Back to tasks</Link>}>
      <Async state={d} sk="detail">{({ task: t, stats: s }) => {
        const live = ['assigned', 'in_progress'].includes(t.status);
        const dl = daysLeft(t.deadlineAt);
        const days = s.byDay.slice(-14).map((x) => ({ label: x.day, a: x.clicks, b: x.eligible }));
        const other = Object.entries(s.reasons).filter(([k]) => k !== 'eligible');
        return (
          <>
            <Card>
              <div className="col" style={{ gap: 16 }}>
                <div className="row wrap" style={{ gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 220 }}><h2 style={{ margin: 0 }}>{t.title}</h2><div className="mut">{[t.brand, t.category].filter(Boolean).join(' · ')}</div></div>
                  <Pill s={t.status} />{live && <Pill s={dl.text} tone={dl.tone === 'neutral' ? 'neutral' : dl.tone} />}
                </div>
                <div><div className="tc-views"><b>{num(t.eligibleViews)}</b><span className="mut">of {num(t.viewsTarget)} views counted</span><span className="pct">{t.progressPct}%</span></div>
                  <div style={{ marginTop: 10 }}><Progress pct={t.progressPct} mark={t.minDeliveryPct} /></div>
                  <small className="mut">Reach {t.minDeliveryPct}% to earn a share of {inr(t.rewardPaise)}. Hit 100% to earn all of it. Due {date(t.deadlineAt)}.</small></div>
                {AT[t.status] !== undefined && <Steps small tone="creator" items={stages(t.status)} />}
                {t.status === 'target_reached' && <button className="btn claimbtn" disabled={busy} onClick={async () => { if (await run(() => api(`/creator/tasks/${t.taskId}/claim`, { body: {} }), 'Reward requested. We will verify the traffic.')) d.reload(); }}><Icon n="star" />Target reached. Claim your {inr(t.rewardPaise)}</button>}
                {t.status === 'claim_requested' && <div className="note info">We are checking your traffic. Your reward lands in your wallet once it is approved, usually within a day or two.</div>}
                {t.status === 'approved' && (t.claim?.rewardPaise ?? t.rewardPaise) === 0 && <div className="note warn">This task ended at {t.claim?.deliveryPct ?? t.progressPct}%, under the {t.minDeliveryPct}% minimum, so there is no reward this time. It also lowers your reliability score.</div>}
                {t.status === 'approved' && (t.claim?.rewardPaise ?? t.rewardPaise) > 0 && <div className="note info has-art"><ArtImg art="claim-approved" size={72} /><span>Approved. {inr(t.claim?.rewardPaise ?? t.rewardPaise)} is in your wallet ({t.claim?.deliveryPct ?? 100}% delivered). You can withdraw on the 24th or 25th.</span></div>}
                {t.status === 'rejected' && <div className="note bad">This claim was not approved.{t.claim?.reason ? ` Reason: ${t.claim.reason}.` : ''} Raise a support ticket if you think this is a mistake.</div>}
              </div>
            </Card>
            <div className="grid g21" style={{ alignItems: 'start' }}>
              <div className="col">
                {(t.brief || t.destination || t.imageUrl) && (
                  <Card title="What to post">
                    <div className="col">
                      {t.imageUrl && <div className="brief-img"><Img src={t.imageUrl} alt="Picture to post" /><a className="btn sec sm" href={t.imageUrl} download={`${t.title.replace(/[^A-Za-z0-9]+/g, '-')}.webp`}><Icon n="download" />Save picture</a></div>}
                      {t.brief && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{t.brief}</p>}
                      {t.destination && <div className="row" style={{ gap: 8 }}><Icon n="globe" /><span>Your link opens <b>{t.destination}</b></span></div>}
                    </div>
                  </Card>)}
                {live && t.link && <Card title="Share your link"><ShareTools link={t.link} title={t.title} brand={t.brand} rewardPaise={t.rewardPaise} /></Card>}
                <Card title="Views per day">
                  {days.length === 0 ? <div className="mut">No visits yet. Share your link to start filling the bar.</div> : <BarChart data={days} />}
                </Card>
              </div>
              <Card title="Where your traffic went">
                <div className="col">
                  <div className="grid g2"><Stat label="Clicks" value={num(s.clicks)} /><Stat label="Counted" value={num(s.eligibleViews)} /></div>
                  {other.length === 0 ? <div className="mut">Every visit counted so far.</div> : (
                    <ul className="how">{other.map(([k, n]) => <li key={k}><b>{num(n)}</b> {WHY[k] ?? k}</li>)}</ul>)}
                  <small className="mut">One view counts per person per day. Only visitors from allowed countries count.</small>
                </div>
              </Card>
            </div>
          </>);
      }}</Async>
    </Page>
  );
}
