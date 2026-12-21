'use client';
import Link from 'next/link';
import { date, daysLeft, inr, num } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { guide, type BrandCampaign } from '@/lib/brand';
import { useMe } from '@/components/Shell';
import { Clip } from '@/components/Clip';
import { Async, Avatar, Card, CountUp, Empty, Icon, Ico3, Ring, Skeleton } from '@/components/ui';
import type { CreatorCard } from '@/components/CreatorCards';
import { cap } from '@/components/MediaKit';
import { compact } from '@/lib/format';
import { Bump, LiveBadge, PaceNote, PulseChart, Spark, TaskRing, greet, istDate, since, useBump, useLive, type DayPoint, type HourPoint, type Pace } from '@/components/live';

export interface Wallet { balancePaise: number; heldPaise: number; subscription: null | { plan: string; expiresAt: string; campaignsUsed: number; campaignLimit: number | null; campaignsLeft: number | null }; transactions: { id: string; kind: string; at: string; amountPaise: number; note?: string | null }[] }
export interface LiveCampaign extends BrandCampaign { today: number; lastViewAt: string | null; spark: number[]; creator: string | null; pace: Pace | null }
export interface BrandDash {
  now: string; delivered: number; todayViews: number;
  quality: { total: number; counted: number; repeats: number; bots: number; otherCountries: number; late: number };
  spend: { chargedPaise: number; finishedViews: number; paidPer1000Paise: number | null; offerPer1000Paise: number | null };
  byDay: DayPoint[]; byHour: HourPoint[]; campaigns: LiveCampaign[];
}

const LIVE = ['assigned', 'in_progress'];

export default function BrandHome() {
  const d = useLive<BrandDash>('/brand/dashboard');
  const wallet = useApi<Wallet>('/brand/wallet');
  const { me } = useMe();
  const bump = useBump(d.data?.todayViews);
  const x = d.data;
  return (
    <div className="page dxp t-br">
      <section className="dx-strip">
        <div><span className="dx-date">{istDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <h1>{greet()}, {me?.displayName?.split(' ')[0] ?? 'there'}</h1></div>
        <div className="dx-strip-r"><LiveBadge at={d.at} now={d.now} stale={d.stale} /><Link className="btn" href="/brand/campaigns/new"><Icon n="plus" />New campaign</Link></div>
      </section>
      {!x ? (d.error ? <Async state={d}>{() => null}</Async> : <Skeleton kind="dashboard" />) : x.campaigns.length === 0 ? <FirstCampaign wallet={wallet.data} /> : (
        <>
          <Pulse x={x} w={wallet.data} bump={bump} />
          <Notices w={wallet.data} />
          <div className="dx-grid">
            <div className="dx-main"><Campaigns x={x} now={d.now} /></div>
            <aside className="dx-side">
              <Quality q={x.quality} />
              <SpendCard x={x} />
              <PlanCard w={wallet.data} x={x} />
            </aside>
          </div>
        </>)}
    </div>
  );
}

function Pulse({ x, w, bump }: { x: BrandDash; w: Wallet | null; bump: ReturnType<typeof useBump> }) {
  const yest = x.byDay[x.byDay.length - 2]?.counted ?? 0;
  const live = x.campaigns.filter((c) => c.task && LIVE.includes(c.task.status));
  return (
    <section className="dx-pulse" aria-label="Live results">
      <div className="dp-top">
        <div className="dp-money">
          <span className="dp-l">Real views delivered</span>
          <div className="dp-big br"><CountUp value={x.delivered} /></div>
          <span className="dp-s">{live.length ? <>{live.length} {live.length === 1 ? 'campaign is' : 'campaigns are'} collecting views now</> : 'No campaign is running right now'}</span>
        </div>
        <div className="dp-today">
          <span className="dp-l">Counted today</span>
          <div className="dp-num"><CountUp value={x.todayViews} /><Bump b={bump} /></div>
          <span className="dp-s">{yest ? <>Yesterday <b>{num(yest)}</b></> : 'Since midnight'}</span>
        </div>
      </div>
      {x.delivered === 0 && !x.byDay.some((d) => d.visits) ? <div className="dp-empty"><img src="/icons3d/insights-empty.webp" alt="" /><div><b>Your results will appear here</b><span>Real views show up live, hour by hour, as soon as a creator starts sharing your campaign.</span></div></div> : <PulseChart hours={x.byHour} days={x.byDay} dark tone="br" label="real views" />}
      <div className="dp-wallet">
        <div><small>Free to use</small><b>{w ? inr(w.balancePaise) : '…'}</b></div>
        <div><small>Reserved</small><b>{w ? inr(w.heldPaise) : '…'}</b></div>
        <div><small>{w?.subscription ? `${w.subscription.plan} plan` : 'Plan'}</small><b>{!w ? '…' : !w.subscription ? 'None yet' : w.subscription.campaignsLeft === null ? 'Unlimited' : `${w.subscription.campaignsLeft} left`}</b></div>
        <Link href="/brand/plans" className="dp-go">{w?.subscription ? 'Add credit' : 'Choose a plan'}<Icon n="chev" /></Link>
      </div>
    </section>
  );
}

function Notices({ w }: { w: Wallet | null }) {
  if (!w) return null;
  const days = w.subscription ? Math.ceil((new Date(w.subscription.expiresAt).getTime() - Date.now()) / 86400_000) : null;
  return (
    <>
      {w.subscription && w.balancePaise === 0 && <div className="note warn">{w.heldPaise > 0 ? 'Everything in your wallet is reserved for running campaigns.' : 'Your wallet is empty.'} <Link href="/brand/plans" className="strong">Add credit</Link> to start another campaign.</div>}
      {days !== null && days <= 14 && <div className="note warn">Your {w.subscription!.plan} plan ends on {date(w.subscription!.expiresAt)} ({days <= 0 ? 'today' : `in ${days} ${days === 1 ? 'day' : 'days'}`}). <Link href="/brand/plans" className="strong">Renew or upgrade</Link></div>}
    </>
  );
}

function Campaigns({ x, now }: { x: BrandDash; now: number }) {
  const c = x.campaigns;
  const live = c.filter((k) => k.task && LIVE.includes(k.task.status));
  const checking = c.filter((k) => k.task && ['target_reached', 'claim_requested', 'approved'].includes(k.task.status) && !k.result && k.status !== 'completed');
  const waiting = c.filter((k) => k.status === 'submitted' || (k.status === 'approved' && (!k.task || k.task.status === 'posted')));
  const finished = c.filter((k) => ['completed', 'rejected', 'cancelled'].includes(k.status) || (k.task && ['expired', 'rejected', 'cancelled'].includes(k.task.status)));
  return (
    <>
      <div className="dx-h"><h2>Live campaigns</h2><Link href="/brand/campaigns">All campaigns ({c.length})</Link></div>
      {live.length === 0 && (waiting.length + checking.length + finished.length > 0)
        ? <div className="dx-card dx-quiet"><Icon n="megaphone" /><span>Nothing is collecting views right now.{waiting.length ? ' Your next campaign starts once a creator is matched.' : ''}</span><Link className="btn sm" href="/brand/campaigns/new">New campaign</Link></div>
        : live.length === 0
        ? <Card><Empty art="empty-campaigns" title="Nothing collecting views right now" hint={waiting.length ? 'Your next campaign starts once a creator is matched.' : 'Start a campaign and a verified creator shares it within a day.'} action={<Link className="btn" href="/brand/campaigns/new">New campaign</Link>} /></Card>
        : <div className="dx-tasks">{live.map((k) => <CampaignCard key={k.id} c={k} now={now} />)}</div>}
      {waiting.length > 0 && <>
        <div className="dx-h"><h2>Getting ready</h2><span>Review takes about a day</span></div>
        <div className="dx-rows">{waiting.map((k) => (
          <Link key={k.id} href={`/brand/campaigns/${k.id}`} className="dx-row">
            <span className="dr-ic"><Icon n={k.status === 'submitted' ? 'clock' : 'users'} /></span>
            <span className="dr-t"><b>{k.title}</b><small>{guide(k)}</small></span>
            <span className="dr-r"><b>{inr(k.budgetPaise)}</b><small>{num(k.viewsTarget)} views</small></span>
          </Link>))}</div>
      </>}
      {checking.length > 0 && <>
        <div className="dx-h"><h2>Target reached</h2><span>Checking the traffic before we settle</span></div>
        <div className="dx-rows">{checking.map((k) => (
          <Link key={k.id} href={`/brand/campaigns/${k.id}`} className="dx-row">
            <TaskRing pct={Math.min(100, ((k.task?.eligibleViews ?? 0) * 100) / k.viewsTarget)} size={42} tone="br" />
            <span className="dr-t"><b>{k.title}</b><small>{num(k.task?.eligibleViews)} of {num(k.viewsTarget)} views{k.creator ? `, shared by ${k.creator}` : ''}</small></span>
            <span className="dr-r"><b>{inr(k.budgetPaise)}</b><small>reserved</small></span>
          </Link>))}</div>
      </>}
      {finished.length > 0 && <>
        <div className="dx-h"><h2>Finished</h2><span>{finished.length}</span></div>
        <div className="dx-rows">{finished.slice(0, 8).map((k) => {
          const per = k.result && k.task?.eligibleViews ? Math.round((k.result.chargePaise * 1000) / k.task.eligibleViews) : null;
          const ok = k.status === 'completed';
          return (
            <div key={k.id} className={`dx-row${ok ? ' paid' : ''}`}>
              <span className={`dr-ic${ok ? ' ok' : ''}`}><Icon n={ok ? 'check' : 'x'} /></span>
              <Link href={`/brand/campaigns/${k.id}`} className="dr-t"><b>{k.title}</b><small>{ok && k.result ? `${k.result.deliveryPct}% delivered${per ? `, ${inr(per)} per 1,000 real views` : ''}` : k.rejectionReason ? `Not approved: ${k.rejectionReason}` : guide(k)}</small></Link>
              <span className="dr-r"><b>{k.result ? inr(k.result.chargePaise) : '₹0'}</b><small>{k.result?.returnedPaise ? `${inr(k.result.returnedPaise)} returned` : 'charged'}</small></span>
              <Link className="btn sm sec dr-again" href={`/brand/campaigns/new?from=${k.id}`}>{ok ? 'Run again' : 'Edit'}</Link>
            </div>);
        })}</div>
      </>}
    </>
  );
}

function CampaignCard({ c, now }: { c: LiveCampaign; now: number }) {
  const got = c.task?.eligibleViews ?? 0;
  const pct = Math.min(100, (got * 100) / Math.max(1, c.viewsTarget));
  const dl = c.task ? daysLeft(c.task.deadlineAt) : null;
  return (
    <article className={`dx-task p-${c.pace?.state ?? 'waiting'}`}>
      <div className="dt-top">
        <TaskRing pct={pct} tone="br" />
        <div className="dt-id"><Link href={`/brand/campaigns/${c.id}`}><h3>{c.title}</h3></Link><small>{num(got)} of {num(c.viewsTarget)} real views</small></div>
        {dl && <span className={`dx-due d-${dl.tone}`}>{dl.text}</span>}
      </div>
      <div className="dt-live">
        <span className="dt-today"><b>{c.today ? `+${num(c.today)}` : '0'}</b> today</span>
        <span className="dt-last">{c.lastViewAt ? <>Last view {since(c.lastViewAt, now)}</> : 'No views yet'}</span>
        <Spark data={c.spark} tone="br" />
      </div>
      <PaceNote pace={c.pace} who="brand" />
      <div className="dt-foot">
        {c.creator ? <span className="dt-who"><Avatar role="creator" name={c.creator} size={28} /><span>Shared by <b>{c.creator}</b></span></span> : <span />}
        <span className="dt-bud"><small>Reserved</small><b>{inr(c.budgetPaise)}</b></span>
      </div>
      <div className="dt-act"><Link className="btn sec" style={{ flex: 1 }} href={`/brand/campaigns/${c.id}`}><Icon n="chart" />Live report</Link></div>
    </article>
  );
}

function Quality({ q }: { q: BrandDash['quality'] }) {
  const pct = q.total ? Math.round((q.counted / q.total) * 100) : 0;
  const parts = [
    { k: 'Counted', v: q.counted, c: '#22B573' },
    { k: 'Same person again', v: q.repeats, c: '#E6A12B' },
    { k: 'Arrived after the target', v: q.late, c: '#9DB4D8' },
    { k: 'Bots and crawlers', v: q.bots, c: '#D8574A' },
    { k: 'Other countries', v: q.otherCountries, c: '#B7A6E0' },
  ].filter((p) => p.v > 0 || p.k === 'Counted');
  return (
    <section className="dx-card dx-qual">
      <h3>Traffic quality</h3>
      {q.total === 0 ? <p className="mut" style={{ margin: 0 }}>Every visit to your links is checked. You see the result here once views arrive.</p> : <>
        <div className="dq-top"><b>{pct}%</b><span>of {num(q.total)} visits were real, new people and counted</span></div>
        <div className="dq-bar">{parts.map((p) => <i key={p.k} style={{ flexGrow: Math.max(p.v, q.total * .006), background: p.c }} title={`${p.k}: ${num(p.v)}`} />)}</div>
        <ul className="dq-list">{parts.map((p) => <li key={p.k}><i style={{ background: p.c }} />{p.k}<b>{num(p.v)}</b></li>)}</ul>
        <small className="mut">You only pay for counted views.</small>
      </>}
    </section>
  );
}

function SpendCard({ x }: { x: BrandDash }) {
  const s = x.spend;
  return (
    <section className="dx-card dx-spend">
      <div className="dm-row"><div><small>Cost per 1,000 real views</small><b>{s.paidPer1000Paise ? inr(s.paidPer1000Paise) : '—'}</b>
        <span className="dx-chg">{s.paidPer1000Paise ? `across ${num(s.finishedViews)} views in finished campaigns` : 'Shown once your first campaign settles'}</span></div>
        <Ico3 n="chart" size={46} /></div>
      <div className="dsp-row"><span>Charged so far</span><b>{inr(s.chargedPaise)}</b></div>
      {s.offerPer1000Paise ? <div className="dsp-row"><span>Running campaigns, per 1,000</span><b>{inr(s.offerPer1000Paise)}</b></div> : null}
    </section>
  );
}

function PlanCard({ w, x }: { w: Wallet | null; x: BrandDash }) {
  if (!w) return null;
  const sub = w.subscription;
  const budgets = x.campaigns.map((c) => c.budgetPaise).sort((a, b) => a - b);
  const typical = budgets.length ? budgets[Math.floor(budgets.length / 2)]! : 0;
  const runs = typical ? Math.floor(w.balancePaise / typical) : 0;
  const used = sub?.campaignLimit ? Math.min(100, (sub.campaignsUsed / sub.campaignLimit) * 100) : 0;
  return (
    <section className="dx-card dx-plan">
      <div className="dm-row"><div><small>Room in your wallet</small><b>{typical && runs ? `${runs} more ${runs === 1 ? 'campaign' : 'campaigns'}` : `${inr(w.balancePaise)} free`}</b>
        <span className="dx-chg">{!typical ? 'Free to use on your next campaign' : runs ? `${inr(w.balancePaise)} free, your usual campaign is ${inr(typical)}` : `Your usual campaign is ${inr(typical)}. Add credit to run another.`}</span></div>
        <Ico3 n="wallet" size={46} /></div>
      {sub ? <div className="dpl">
        <div className="dpl-t"><span><b>{sub.plan}</b> plan</span><small>until {date(sub.expiresAt)}</small></div>
        {sub.campaignLimit !== null && <><div className="dpl-bar"><i style={{ width: `${used}%` }} /></div><small className="mut">{sub.campaignsUsed} of {sub.campaignLimit} campaigns used</small></>}
      </div> : null}
      <Link className="btn sec" href="/brand/plans">{sub ? 'Add credit or change plan' : 'Choose a plan'}</Link>
    </section>
  );
}

function FirstCampaign({ wallet }: { wallet: Wallet | null }) {
  const { me } = useMe();
  const prof = useApi<{ businessName?: string; gstin?: string | null; address?: string | null; website?: string | null }>('/me/profile');
  const saved = useApi<CreatorCard[]>('/brand/creators?saved=1');
  const top = useApi<CreatorCard[]>('/brand/creators?sort=best');
  const p = prof.data;
  const items: { done: boolean; title: string; note: string; href: string; cta: string; optional?: boolean }[] = [
    { done: me?.status === 'approved', title: 'Account verified', note: me?.status === 'approved' ? 'Your business is verified.' : 'Our team checks your details, usually within a day.', href: '/brand/verify', cta: 'See status' },
    { done: !!wallet?.subscription, title: 'Choose a plan', note: 'Its price becomes wallet credit you spend on campaigns.', href: '/brand/plans', cta: 'See plans' },
    { done: !!(p?.gstin && p?.address), title: 'Add GST details', note: 'Your GSTIN and billing address appear on every invoice.', href: '/brand/profile', cta: 'Add details', optional: true },
    { done: (saved.data?.length ?? 0) > 0, title: 'Save creators you like', note: 'We ask them first when we match your campaigns.', href: '/brand/creators', cta: 'Find creators', optional: true },
    { done: false, title: 'Launch your first campaign', note: 'Pick a link, views and budget. It takes about two minutes.', href: '/brand/campaigns/new', cta: 'Create a campaign' },
  ];
  const doneN = items.filter((i) => i.done).length;
  const next = items.find((i) => !i.done && !i.optional) ?? items.find((i) => !i.done);
  return (
    <>
      <section className="fb-hero">
        <img src="/covers/cover-brand-welcome.webp" alt="" />
        <div className="fb-t">
          <small>Welcome to CreatorPayin{p?.businessName ? `, ${p.businessName}` : ''}</small>
          <h2>Reach real people through verified creators</h2>
          <p>You set the views and the budget. A verified creator shares your link, every visit is checked, and you pay only for real views.</p>
          {next && <Link className="btn gold" href={next.href}>{next.cta}<Icon n="chev" /></Link>}
        </div>
      </section>
      <div className="dx-grid">
        <section className="dx-card fb-list">
          <div className="fb-h"><Ring pct={(doneN / items.length) * 100} label={`${doneN}/${items.length}`} /><div><h3>Get set up</h3><small>{doneN === items.length ? 'All done.' : `${items.length - doneN} ${items.length - doneN === 1 ? 'step' : 'steps'} left. The optional ones help but can wait.`}</small></div></div>
          <ol>{items.map((it, k) => (
            <li key={it.title} className={`${it.done ? 'done' : ''}${it === next ? ' next' : ''}`}>
              <span className="fb-n">{it.done ? <Icon n="check" /> : k + 1}</span>
              <span className="fb-tx"><b>{it.title}{it.optional && <em>optional</em>}</b><small>{it.note}</small></span>
              {!it.done && <Link className={`btn sm${it === next ? '' : ' sec'}`} href={it.href}>{it.cta}</Link>}
            </li>))}</ol>
        </section>
        <aside className="dx-side">
          <section className="dx-card"><h3>How it works</h3><Clip name="brand-explainer" label="How it works: your campaign goes to verified creators and real views fill up" className="wide" /></section>
          {(top.data?.length ?? 0) > 0 && <section className="dx-card fb-cr"><h3>Creators ready now</h3>
            {top.data!.slice(0, 3).map((c) => (
              <Link key={c.id} href={`/brand/creators/${c.id}`} className="fb-crr"><Avatar role="creator" name={c.name} size={40} src={c.avatarUrl} /><span><b>{c.name}</b><small>{c.niches.slice(0, 2).map(cap).join(', ')}</small></span><em>{compact(c.followers)}</em></Link>))}
            <Link href="/brand/creators" className="fb-more">Browse all creators<Icon n="chev" /></Link>
          </section>}
        </aside>
      </div>
    </>
  );
}

