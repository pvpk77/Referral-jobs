'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { daysLeft, inr, num, payoutWindow, ordinal } from '@/lib/format';
import { useAction, useApi, useToast, usePayoutDays } from '@/lib/hooks';
import { useMe } from '@/components/Shell';
import { Tour, TourButton, useTour } from '@/components/Tour';
import { Async, Card, CountUp, Empty, Icon, Ico3, Ring, Skeleton, Steps } from '@/components/ui';
import { ChecklistView, completeness, profileChecks, type CreatorProfile } from '@/components/Checklist';
import { Bump, LiveBadge, MoneyBar, PaceNote, PulseChart, Spark, TaskRing, greet, istDate, shareLink, since, useBump, useLive, type DayPoint, type HourPoint, type Pace } from '@/components/live';

export interface Task {
  taskId: string; title: string; category: string | null; status: string; brand: string | null; imageUrl?: string | null; brief: string | null; destination: string | null;
  viewsTarget: number; eligibleViews: number; progressPct: number; rewardPaise: number; minDeliveryPct: number; deadlineAt: string; link: string | null;
  claim: null | { status: string; rewardPaise: number | null; deliveryPct: number | null; reason: string | null; decidedAt: string | null };
}
export interface LiveTask extends Task { today: number; lastViewAt: string | null; spark: number[]; earningNowPaise: number; pace: Pace }
interface Earnings { pendingPaise: number; availablePaise: number; inPayoutPaise: number; paidPaise: number; reliabilityScore: number; profileStrength: number; monthPaise: number; lastMonthPaise: number }
export interface CreatorDash { now: string; earnings: Earnings; todayViews: number; rank: number | null; rankedCreators: number; byDay: DayPoint[]; byHour: HourPoint[]; tasks: LiveTask[] }

const SHARING = ['assigned', 'in_progress'];
const OPEN = [...SHARING, 'target_reached', 'claim_requested'];

export default function CreatorHome() {
  const d = useLive<CreatorDash>('/creator/dashboard');
  const { me } = useMe();
  const bump = useBump(d.data?.todayViews);
  const tour = useTour('creator');
  const x = d.data;
  return (
    <div className="page dxp t-cr">
      <section className="dx-strip">
        <div><span className="dx-date">{istDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <h1>{greet()}, {me?.displayName?.split(' ')[0] ?? 'there'}</h1></div>
        <div className="dx-strip-r">{tour.available && <TourButton onClick={tour.show} />}<LiveBadge at={d.at} now={d.now} stale={d.stale} /></div>
      </section>
      {tour.open && <Tour role="creator" onClose={tour.close} />}
      {!x ? (d.error ? <Async state={d}>{() => null}</Async> : <Skeleton kind="dashboard" />) : x.tasks.length === 0 ? <><Wallet e={x.earnings} /><FirstTask /></> : (
        <>
          <Pulse x={x} bump={bump} />
          <div className="dx-grid">
            <div className="dx-main"><Tasks x={x} reload={d.reload} now={d.now} /></div>
            <aside className="dx-side">
              <PayoutCard e={x.earnings} />
              <MonthCard x={x} />
              <Standing e={x.earnings} />
            </aside>
          </div>
        </>)}
    </div>
  );
}

/** The live panel: money being earned now, today's views, the chart and the wallet. */
function Pulse({ x, bump }: { x: CreatorDash; bump: ReturnType<typeof useBump> }) {
  const open = x.tasks.filter((t) => OPEN.includes(t.status));
  const now = open.reduce((a, t) => a + (t.status === 'target_reached' ? t.rewardPaise : t.earningNowPaise), 0);
  const full = open.reduce((a, t) => a + t.rewardPaise, 0);
  const yest = x.byDay[x.byDay.length - 2]?.counted ?? 0;
  const e = x.earnings;
  return (
    <section className="dx-pulse isl" aria-label="Live earnings">
      <div className="dp-top">
        <div className="dp-money">
          <span className="dp-l">Earning on your tasks now</span>
          <div className="dp-big"><CountUp value={now} format={inr} step={100} /></div>
          {full > 0 && <span className="dp-s">{now >= full ? 'Every open task is at its target' : <>{inr(full)} when every task reaches 100%</>}</span>}
        </div>
        <div className="dp-today">
          <span className="dp-l">Counted today</span>
          <div className="dp-num"><CountUp value={x.todayViews} />{<Bump b={bump} />}</div>
          <span className="dp-s">{yest ? <>Yesterday <b>{num(yest)}</b></> : 'Views counted since midnight'}</span>
        </div>
      </div>
      <PulseChart hours={x.byHour} days={x.byDay} dark tone="cr" />
      <div className="dp-wallet">
        <div><small>Ready to withdraw</small><b>{inr(e.availablePaise)}</b></div>
        <div><small>Being paid</small><b>{inr(e.inPayoutPaise)}</b></div>
        <div><small>Paid to you</small><b>{inr(e.paidPaise)}</b></div>
        <Link href="/creator/earnings" className="dp-go">Earnings<Icon n="chev" /></Link>
      </div>
    </section>
  );
}

function Tasks({ x, reload, now }: { x: CreatorDash; reload: () => void; now: number }) {
  const ready = x.tasks.filter((t) => t.status === 'target_reached');
  const live = x.tasks.filter((t) => SHARING.includes(t.status));
  const checking = x.tasks.filter((t) => t.status === 'claim_requested');
  const done = x.tasks.filter((t) => !OPEN.includes(t.status));
  return (
    <>
      {ready.map((t) => <ReadyCard key={t.taskId} t={t} reload={reload} />)}
      <div className="dx-h"><h2>Sharing now</h2><span>{live.length ? `${live.length} ${live.length === 1 ? 'task' : 'tasks'}` : ''}</span></div>
      {live.length === 0 && (ready.length + checking.length + done.length > 0)
        ? <div className="dx-card dx-quiet"><Icon n="tasks" /><span>No task to share right now. We notify you when the next one is matched to you.</span></div>
        : live.length === 0
        ? <Card><Empty art="empty-tasks" title="No task to share right now" hint="New tasks are matched to your profile. You will get a notification when one arrives." /></Card>
        : <div className="dx-tasks">{live.map((t) => <TaskCard key={t.taskId} t={t} now={now} />)}</div>}
      {checking.length > 0 && <>
        <div className="dx-h"><h2>Being checked</h2><span>Usually a day or two</span></div>
        <div className="dx-rows">{checking.map((t) => (
          <Link key={t.taskId} href={`/creator/tasks/${t.taskId}`} className="dx-row">
            <TaskRing pct={t.progressPct} size={42} />
            <span className="dr-t"><b>{t.title}</b><small>{num(t.eligibleViews)} of {num(t.viewsTarget)} views. We are verifying the traffic.</small></span>
            <span className="dr-r"><b>{inr(t.earningNowPaise)}</b><small>if approved</small></span>
          </Link>))}</div>
      </>}
      {done.length > 0 && <>
        <div className="dx-h"><h2>Finished</h2><Link href="/creator/earnings">All earnings</Link></div>
        <div className="dx-rows">{done.slice(0, 6).map((t) => {
          const paid = t.status === 'approved' && (t.claim?.rewardPaise ?? t.rewardPaise) > 0;
          const under = t.status === 'approved' && !paid;
          return (
            <Link key={t.taskId} href={`/creator/tasks/${t.taskId}`} className={`dx-row${paid ? ' paid' : ''}`}>
              <span className={`dr-ic${paid ? ' ok' : ''}`}><Icon n={paid ? 'check' : under ? 'flag' : 'x'} /></span>
              <span className="dr-t"><b>{t.title}</b><small>{under ? `Ended at ${t.claim?.deliveryPct ?? t.progressPct}%, under the ${t.minDeliveryPct}% minimum` : t.status === 'rejected' ? (t.claim?.reason ?? 'Not approved') : t.status === 'expired' ? 'Ended below the minimum' : `${t.claim?.deliveryPct ?? t.progressPct}% delivered${t.brand ? ` for ${t.brand}` : ''}`}</small></span>
              <span className="dr-r"><b>{paid ? inr(t.claim?.rewardPaise ?? t.rewardPaise) : '₹0'}</b><small>{paid ? 'earned' : under ? 'below minimum' : t.status === 'rejected' ? 'rejected' : 'expired'}</small></span>
            </Link>);
        })}</div>
      </>}
    </>
  );
}

function TaskCard({ t, now }: { t: LiveTask; now: number }) {
  const toast = useToast();
  const dl = daysLeft(t.deadlineAt);
  const copy = async () => { if (!t.link) return; try { await navigator.clipboard.writeText(t.link); toast('Link copied'); } catch { toast('Could not copy. Open the task and select the link.', true); } };
  return (
    <article className={`dx-task p-${t.pace.state}`}>
      <div className="dt-top">
        <TaskRing pct={t.progressPct} min={t.minDeliveryPct} />
        <div className="dt-id"><Link href={`/creator/tasks/${t.taskId}`}><h3>{t.title}</h3></Link><small>{t.brand ?? t.category ?? ''}</small></div>
        <span className={`dx-due d-${dl.tone}`}>{dl.text}</span>
      </div>
      <div className="dt-live">
        <span className="dt-today"><b>{t.today ? `+${num(t.today)}` : '0'}</b> today</span>
        <span className="dt-last">{t.lastViewAt ? <>Last view {since(t.lastViewAt, now)}</> : 'No views yet'}</span>
        <Spark data={t.spark} />
      </div>
      <MoneyBar eligible={t.eligibleViews} target={t.viewsTarget} minPct={t.minDeliveryPct} rewardPaise={t.rewardPaise} earnPaise={t.earningNowPaise} />
      <PaceNote pace={t.pace} who="creator" />
      <div className="dt-act">
        <button className="btn dt-share" onClick={() => t.link && shareLink(t.link, t.title, t.brand, toast)} disabled={!t.link}><Icon n="link" />Share link</button>
        <button className="btn sec dt-ic" onClick={copy} disabled={!t.link} aria-label="Copy link" title="Copy link"><Icon n="copy" /></button>
        <Link className="btn sec" href={`/creator/tasks/${t.taskId}`}>Details</Link>
      </div>
    </article>
  );
}

function ReadyCard({ t, reload }: { t: LiveTask; reload: () => void }) {
  const { run, busy } = useAction();
  return (
    <article className="dx-ready">
      <Ico3 n="trophy" size={56} />
      <div className="dr-main"><small>Target reached</small><h3>{t.title}</h3><span>{num(t.eligibleViews)} real views delivered. Claim it so we can verify and pay you.</span></div>
      <button className="btn claimbtn" disabled={busy} onClick={async () => { if (await run(() => api(`/creator/tasks/${t.taskId}/claim`, { body: {} }), 'Reward requested. We will verify the traffic.')) reload(); }}><Icon n="star" />Claim {inr(t.rewardPaise)}</button>
    </article>
  );
}

function PayoutCard({ e }: { e: Earnings }) {
  const pd = usePayoutDays();
  const win = payoutWindow(new Date(), pd.startDay, pd.endDay);
  const on = win.open ? new Date() : win.on;
  return (
    <section className={`dx-card dx-payout${win.open ? ' open' : ''}`}>
      <div className="dpo-cal"><small>{istDate(on, { month: 'short' }).toUpperCase()}</small><b>{istDate(on, { day: 'numeric' })}</b></div>
      <div className="dpo-t">
        <b>{win.open ? 'Withdrawals are open' : `Withdrawals open in ${win.days} ${win.days === 1 ? 'day' : 'days'}`}</b>
        <small>{ordinal(pd.startDay)}{pd.endDay !== pd.startDay ? ` and ${ordinal(pd.endDay)}` : ''} of every month</small>
      </div>
      <div className="dpo-amt"><span>Ready</span><b>{inr(e.availablePaise)}</b></div>
      {win.open && e.availablePaise > 0 ? <Link className="btn" href="/creator/payouts">Withdraw now</Link> : <Link className="btn sec" href="/creator/payouts">Payout details</Link>}
    </section>
  );
}

function MonthCard({ x }: { x: CreatorDash }) {
  const e = x.earnings;
  const ch = e.lastMonthPaise ? Math.round(((e.monthPaise - e.lastMonthPaise) / e.lastMonthPaise) * 100) : null;
  return (
    <section className="dx-card dx-month">
      <div className="dm-row"><div><small>Earned this month</small><b><CountUp value={e.monthPaise} format={inr} step={100} /></b>
        <span className={`dx-chg${ch === null ? '' : ch >= 0 ? ' up' : ' down'}`}>{ch === null ? (e.monthPaise ? 'Your first month' : 'Approved rewards count here') : `${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch)}% on last month`}</span></div>
        <Ico3 n="coin" size={48} /></div>
      <Link href="/creator/leaderboard" className="dm-rank">
        <Ico3 n="trophy" size={34} />
        <span>{x.rank ? <><b>#{x.rank}</b> on this month&apos;s leaderboard</> : <>Earn a reward to join the leaderboard</>}</span><Icon n="chev" />
      </Link>
    </section>
  );
}

function Standing({ e }: { e: Earnings }) {
  return (
    <section className="dx-card dx-stand">
      <h3>Your standing</h3>
      <div className="ds-rings">
        <div><Ring pct={e.reliabilityScore} /><span><b>Reliability</b><small>Higher scores get new tasks first</small></span></div>
        <div><Ring pct={e.profileStrength} /><span><b>Profile strength</b><small>Set after we check your channels</small></span></div>
      </div>
      <details className="ds-how"><summary>How reliability moves</summary>
        <ul><li><b>+3</b> full target reached</li><li><b>−5</b> partial delivery</li><li><b>−10</b> below the minimum</li><li><b>−15</b> invalid traffic</li></ul>
        <Link href="/creator/profile">Improve your profile</Link>
      </details>
    </section>
  );
}

function Wallet({ e }: { e: Earnings }) {
  if (!e.availablePaise && !e.paidPaise && !e.inPayoutPaise) return null;
  return <div className="dx-card dx-wmini"><span>Ready to withdraw <b>{inr(e.availablePaise)}</b></span><span>Paid to you <b>{inr(e.paidPaise)}</b></span><Link href="/creator/earnings">Earnings</Link></div>;
}

/** What a task will look like once one is assigned: a sample card, its bar filling once. */
function TaskExample() {
  return (
    <div className="tex" aria-label="Example of a task: Walk-in drive in Pune, 730 of 1,000 real views, earn 860 rupees">
      <span className="tex-tag">Example</span>
      <div className="tex-h"><span className="tex-av" aria-hidden="true">NC</span><span><b>Walk-in drive in Pune</b><small>Northwind Careers</small></span></div>
      <div className="tex-bar" aria-hidden="true"><i /></div>
      <div className="tex-row"><span><b>730</b> of 1,000 real views</span><span className="tex-due">6 days left</span></div>
      <div className="tex-link" aria-hidden="true"><Icon n="link" /><span>r.creatorpayin…/ab12cd</span><em>Copy</em></div>
      <div className="tex-pay"><span>You earn</span><b>{inr(86000)}</b></div>
    </div>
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
        <div className="explain"><TaskExample /><div className="explain-steps">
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

