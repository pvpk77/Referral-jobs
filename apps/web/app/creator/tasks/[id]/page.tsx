'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { date, daysLeft, inr, num, ordinal } from '@/lib/format';
import { useAction, usePayoutDays, useToast } from '@/lib/hooks';
import { ArtImg, Async, Icon, Img, Pill, Skeleton, Steps, type StepItem } from '@/components/ui';
import { ShareTools } from '@/components/Share';
import { CreatorPostViews } from '@/components/PostViews';
import { Bump, LiveBadge, MoneyBar, PaceNote, PulseChart, TaskRing, VisitMix, lastDays, shareLink, since, useBump, useLive } from '@/components/live';
import type { CreatorDash, Task } from '../../page';

interface Stats { clicks: number; totalViews: number; eligibleViews: number; byDay: { day: string; clicks: number; eligible: number }[]; byHour: { h: string; clicks: number; eligible: number }[]; reasons: Record<string, number>; lastViewAt: string | null; today: number }

const STAGES = ['Assigned', 'Sharing', 'Target reached', 'Claimed', 'Credited'];
const AT: Record<string, number> = { assigned: 0, in_progress: 1, target_reached: 2, claim_requested: 3, approved: 4 };
const stages = (status: string): StepItem[] => STAGES.map((label, i) => {
  const at = AT[status];
  return { label, state: at === undefined ? 'todo' : i < at || (at === 4 && i === 4) ? 'done' : i === at ? 'now' : 'todo' };
});

export default function TaskDetail() {
  const id = String(useParams().id);
  const d = useLive<{ task: Task; stats: Stats }>(`/creator/tasks/${id}`);
  const dash = useLive<CreatorDash>('/creator/dashboard', 60_000);
  const { run, busy } = useAction();
  const toast = useToast();
  const pd = usePayoutDays();
  const bump = useBump(d.data?.stats.today);
  const lt = dash.data?.tasks.find((t) => t.taskId === id);
  if (!d.data) return <div className="page dxp t-cr">{d.error ? <Async state={d}>{() => null}</Async> : <Skeleton kind="detail" />}</div>;
  const { task: t, stats: s } = d.data;
  const live = ['assigned', 'in_progress'].includes(t.status);
  const dl = daysLeft(t.deadlineAt);
  const paidPaise = t.claim?.rewardPaise ?? t.rewardPaise;
  const hours = s.byHour.slice(-24).map((x) => ({ h: x.h, counted: x.eligible, visits: x.clicks }));
  return (
    <div className="page dxp t-cr">
      <div className="dx-back"><Link href="/creator"><Icon n="chev" />My tasks</Link><LiveBadge at={d.at} now={d.now} stale={d.stale} /></div>
      <section className="dx-pulse isl dx-detail" aria-label="Task progress">
        <div className="dd-top">
          <TaskRing pct={t.progressPct} min={t.minDeliveryPct} size={96} />
          <div className="dd-id">
            <small>{t.brand ?? t.category ?? 'Task'}</small>
            <h1>{t.title}</h1>
            <div className="dd-pills"><Pill s={t.status} />{live && <span className={`dx-due d-${dl.tone}`}>{dl.text}, due {date(t.deadlineAt)}</span>}</div>
          </div>
        </div>
        <div className="dd-nums">
          <div><small>Counted</small><b>{num(t.eligibleViews)}<em>/ {num(t.viewsTarget)}</em></b></div>
          <div><small>Today</small><b className="g">{num(s.today)}<Bump b={bump} /></b></div>
          <div><small>Last view</small><b className="sm">{s.lastViewAt ? since(s.lastViewAt, d.now) : 'None yet'}</b></div>
        </div>
        <PulseChart hours={hours} days={lastDays(s.byDay)} dark tone="cr" />
        <div className="dp-wallet dd-act">
          {live && t.link ? <>
            <button className="btn w dp-btn" onClick={() => shareLink(t.link!, t.title, t.brand, toast)}><Icon n="link" />Share link</button>
            <a className="btn ghost dp-btn" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${t.title}${t.brand ? ` at ${t.brand}` : ''}. Take a look: ${t.link}`)}`}><Icon n="whatsapp" />WhatsApp</a>
          </> : t.status === 'target_reached'
            ? <button className="btn w dp-btn" disabled={busy} onClick={async () => { if (await run(() => api(`/creator/tasks/${t.taskId}/claim`, { body: {} }), 'Reward requested. We will verify the traffic.')) d.reload(); }}><Icon n="star" />Claim {inr(t.rewardPaise)}</button>
            : <span className="dd-state">{t.status === 'claim_requested' ? 'We are checking the traffic. Usually a day or two.' : t.status === 'approved' ? (paidPaise > 0 ? `${inr(paidPaise)} credited to your wallet` : 'Ended under the minimum') : 'This task has ended'}</span>}
        </div>
      </section>

      {t.status === 'approved' && paidPaise === 0 && <div className="note warn">This task ended at {t.claim?.deliveryPct ?? t.progressPct}%, under the {t.minDeliveryPct}% minimum, so there is no reward this time. It also lowers your reliability score.</div>}
      {t.status === 'approved' && paidPaise > 0 && <div className="note info has-art"><ArtImg art="claim-approved" size={72} /><span>Approved. {inr(paidPaise)} is in your wallet ({t.claim?.deliveryPct ?? 100}% delivered). You can withdraw on the {ordinal(pd.startDay)}{pd.endDay !== pd.startDay ? ` or ${ordinal(pd.endDay)}` : ''}.</span></div>}
      {t.status === 'rejected' && <div className="note bad">This claim was not approved.{t.claim?.reason ? ` Reason: ${t.claim.reason}.` : ''} Raise a support ticket if you think this is a mistake.</div>}

      <div className="dx-grid">
        <div className="dx-main">
          {live && t.link && <section className="dx-card"><h3>Share your link</h3><ShareTools link={t.link} title={t.title} brand={t.brand} rewardPaise={t.rewardPaise} /></section>}
          {(live || ['target_reached', 'claim_requested'].includes(t.status)) && <CreatorPostViews taskId={t.taskId} live={live || ['target_reached', 'claim_requested'].includes(t.status)} onChanged={d.reload} />}
          {(t.brief || t.destination || t.imageUrl) && (
            <section className="dx-card"><h3>What to post</h3>
              <div className="col">
                {t.imageUrl && <div className="brief-img"><Img src={t.imageUrl} alt="Picture to post" /><a className="btn sec sm" href={t.imageUrl} download={`${t.title.replace(/[^A-Za-z0-9]+/g, '-')}.webp`}><Icon n="download" />Save picture</a></div>}
                {t.brief && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{t.brief}</p>}
                {t.destination && <div className="row" style={{ gap: 8 }}><Icon n="globe" /><span>Your link opens <b>{t.destination}</b></span></div>}
              </div>
            </section>)}
          {AT[t.status] !== undefined && <section className="dx-card"><h3>Where this task is</h3><Steps small tone="creator" items={stages(t.status)} /></section>}
        </div>
        <aside className="dx-side">
          <section className="dx-card"><h3>Your reward</h3>
            <div className="col" style={{ gap: 12 }}>
              <MoneyBar eligible={t.eligibleViews} target={t.viewsTarget} minPct={t.minDeliveryPct} rewardPaise={t.rewardPaise} earnPaise={lt?.earningNowPaise ?? 0} />
              {live && <PaceNote pace={lt?.pace ?? null} who="creator" />}
              <small className="mut">Reach {t.minDeliveryPct}% to earn a share of {inr(t.rewardPaise)}. Reach 100% to earn all of it.</small>
            </div>
          </section>
          <section className="dx-card dx-qual"><h3>Where your traffic went</h3><VisitMix reasons={s.reasons} note="One view counts per person per day, from allowed countries." /></section>
        </aside>
      </div>
    </div>
  );
}
