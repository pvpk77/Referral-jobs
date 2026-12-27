'use client';
import { safeHref } from '@/lib/safe';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { date, daysLeft, inr, num } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { TImg, Avatar, Async, Icon, Ico3, Img, Pill, Skeleton, Steps, type StepItem } from '@/components/ui';
import { Bump, LiveBadge, PaceNote, PulseChart, TaskRing, VisitMix, lastDays, since, useBump, useLive } from '@/components/live';
import type { BrandDash, LiveCampaign } from '../../page';

type Campaign = LiveCampaign & { preferred?: { id: string; name: string; avatarUrl: string | null }[] };
interface Stats { clicks: number; totalViews: number; eligibleViews: number; byDay: { day: string; clicks: number; eligible: number }[]; byHour: { h: string; clicks: number; eligible: number }[]; reasons: Record<string, number>; lastViewAt: string | null; today: number }
function timeline(c: Campaign): StepItem[] {
  const t = c.task?.status;
  const at = c.status === 'rejected' || c.status === 'cancelled' ? -1 : c.status === 'completed' || t === 'approved' ? 4 : t === 'target_reached' || t === 'claim_requested' ? 3 : t === 'in_progress' || t === 'assigned' ? 2 : c.status === 'approved' || t === 'posted' ? 1 : 0;
  const labels = ['Sent for review', 'Approved', 'Creator sharing', 'Checking traffic', 'Settled'];
  const notes = ['We check it', 'Matching a creator', 'Views are counting', 'Before we charge', 'Unused budget returned'];
  return labels.map((label, i) => ({ label, note: notes[i], state: at < 0 ? (i === 0 ? 'done' : 'todo') : i < at ? 'done' : i === at ? 'now' : 'todo' }));
}

export default function CampaignDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const dash = useLive<BrandDash>('/brand/dashboard');
  const stats = useLive<Stats>(`/brand/campaigns/${id}/stats`);
  const { run, busy } = useAction();
  const bump = useBump(stats.data?.today);
  if (!dash.data) return <div className="page dxp t-br">{dash.error ? <Async state={dash}>{() => null}</Async> : <Skeleton kind="detail" />}</div>;
  const c = dash.data.campaigns.find((x) => x.id === id) as Campaign | undefined;
  if (!c) return <div className="page dxp t-br"><div className="note bad">Campaign not found. <Link href="/brand" className="strong">Back to the dashboard</Link></div></div>;
  const s = stats.data;
  const got = c.task?.eligibleViews ?? 0;
  const pct = Math.min(100, (got * 100) / Math.max(1, c.viewsTarget));
  const live = !!c.task && ['assigned', 'in_progress'].includes(c.task.status);
  const dl = live && c.task ? daysLeft(c.task.deadlineAt) : null;
  const hours = (s?.byHour ?? []).slice(-24).map((x) => ({ h: x.h, counted: x.eligible, visits: x.clicks }));
  const per = c.result && got ? Math.round((c.result.chargePaise * 1000) / got) : null;
  return (
    <div className="page dxp t-br">
      <div className="dx-back"><Link href="/brand"><Icon n="chev" />Dashboard</Link>{c.task && <LiveBadge at={stats.at} now={stats.now} stale={stats.stale} />}</div>
      <section className="dx-pulse isl dx-detail" aria-label="Campaign progress">
        <div className="dd-top">
          <TaskRing pct={pct} size={96} tone="br" />
          <div className="dd-id">
            <small>{c.category ?? 'Campaign'}, created {date(c.createdAt)}</small>
            <h1>{c.title}</h1>
            <div className="dd-pills"><Pill s={c.status} />{dl && <span className={`dx-due d-${dl.tone}`}>{dl.text}</span>}</div>
          </div>
        </div>
        {c.task ? <>
          <div className="dd-nums">
            <div><small>Real views</small><b>{num(got)}<em>/ {num(c.viewsTarget)}</em></b></div>
            <div><small>Today</small><b className="g">{num(s?.today ?? c.today)}<Bump b={bump} /></b></div>
            <div><small>Last view</small><b className="sm">{(s?.lastViewAt ?? c.lastViewAt) ? since(s?.lastViewAt ?? c.lastViewAt, stats.now) : 'None yet'}</b></div>
          </div>
          {!s ? <div style={{ height: 190 }} /> : s.clicks === 0 ? <div className="dp-empty"><TImg src="/icons3d/insights-empty.webp" alt="" /><div><b>Waiting for the first visits</b><span>The chart fills in live as soon as people open the link.</span></div></div> : <PulseChart hours={hours} days={lastDays(s.byDay)} dark tone="br" label="real views" />}
        </> : <div className="dd-wait-w"><Ico3 n={c.rejectionReason || c.status === 'rejected' ? 'status-rejected' : c.status === 'submitted' ? 'status-review' : 'status-matching'} fb={c.status === 'submitted' ? 'calendar' : c.rejectionReason ? 'shield' : 'people'} size={88} /><p className="dd-wait">{c.status === 'submitted' ? 'Our team reviews new campaigns within a day. Your budget stays reserved until then.' : c.rejectionReason ? `Not approved: ${c.rejectionReason}. Nothing was charged.` : 'Approved. We are matching it with a creator. Views start counting once they share it.'}</p></div>}
        <div className="dp-wallet dd-act">
          {c.creator ? <span className="dt-who dk"><Avatar role="creator" name={c.creator} size={30} /><span>Shared by <b>{c.creator}</b></span></span> : <span className="dd-state">{c.status === 'submitted' ? 'Waiting for review' : 'No creator yet'}</span>}
          <span className="dd-bud"><small>{c.result ? 'Charged' : 'Reserved'}</small><b>{inr(c.result ? c.result.chargePaise : c.budgetPaise)}</b></span>
          {c.status === 'submitted' && <button className="btn ghost dp-btn" disabled={busy} onClick={async () => { if (await run(() => api(`/brand/campaigns/${id}/withdraw`, { body: {} }), 'Campaign withdrawn. Nothing was charged.')) router.replace('/brand'); }}>Withdraw</button>}
          {['completed', 'rejected', 'cancelled'].includes(c.status) && <Link className="btn w dp-btn" href={`/brand/campaigns/new?from=${c.id}`}>{c.status === 'completed' ? 'Run again' : 'Edit and resubmit'}</Link>}
        </div>
      </section>

      <div className="dx-grid">
        <div className="dx-main">
          {c.result && (
            <section className="dx-card dd-final"><div className="dd-final-h"><Ico3 n="status-complete" fb="trophy" size={64} /><div><h3>Final result</h3><small className="mut">Settled. Unused budget went back to your wallet.</small></div>{s && <button className="btn sec sm" onClick={() => downloadReport(c, s)}><Icon n="download" />Download report</button>}</div>
              <div className="dd-res">
                <div><small>Delivered</small><b>{c.result.deliveryPct}%</b><span>{num(got)} of {num(c.viewsTarget)} views</span></div>
                <div><small>You were charged</small><b>{inr(c.result.chargePaise)}</b><span>{per ? `${inr(per)} per 1,000 real views` : 'for views delivered'}</span></div>
                <div><small>Released back</small><b>{inr(c.result.returnedPaise)}</b><span>the undelivered part</span></div>
              </div>
            </section>)}
          {live && s && <div className="dd-rep"><button className="btn sec sm" onClick={() => downloadReport(c, s)}><Icon n="download" />Download report so far</button></div>}
          {live && <section className="dx-card"><h3>Pace</h3><div className="col" style={{ gap: 8 }}><PaceNote pace={c.pace} who="brand" />{c.pace && c.pace.ratePerDay > 0 && <small className="mut">About {num(c.pace.ratePerDay)} real views a day over the last three days. {c.pace.daysLeft} days to the deadline.</small>}</div></section>}
          {!['rejected', 'cancelled'].includes(c.status) && <section className="dx-card"><h3>Where your campaign is</h3><Steps tone="brand" items={timeline(c)} />{c.task && <small className="mut" style={{ display: 'block', marginTop: 12 }}><Icon n="clock" /> Creator deadline: {date(c.task.deadlineAt)}</small>}</section>}
          <section className="dx-card"><h3>Your campaign</h3>
            <div className="col" style={{ gap: 12 }}>
              <a className="dd-link" href={safeHref(c.targetUrl)} target="_blank" rel="noreferrer"><Icon n="globe" />{c.targetUrl}</a>
              {(c.preferred?.length ?? 0) > 0 && <div className="asked"><small className="mut">Creators you requested</small><div className="avs">{c.preferred!.map((p) => <Link key={p.id} href={`/brand/creators/${p.id}`} title={p.name}><Avatar role="creator" name={p.name} size={32} src={p.avatarUrl} /></Link>)}</div></div>}
              {(c.description || c.imageUrl) && <div className="brief">{c.imageUrl && <Img src={c.imageUrl} alt="Campaign picture" />}{c.description && <div className="caption"><small className="mut">Your note to creators</small><p>{c.description}</p></div>}</div>}
              <div className="dsp-row" style={{ marginTop: 0 }}><span>Budget</span><b>{inr(c.budgetPaise)} for {num(c.viewsTarget)} views</b></div>
            </div>
          </section>
        </div>
        <aside className="dx-side">
          <section className="dx-card dx-qual"><h3>Traffic quality</h3>{s ? <VisitMix reasons={s.reasons} note="You only pay for counted views." /> : <Skeleton kind="block" />}</section>
          {s && s.clicks > 0 && <section className="dx-card"><h3>Visits</h3>
            <div className="dsp-row" style={{ marginTop: 0, borderTop: 0, paddingTop: 0 }}><span>Every click on the link</span><b>{num(s.clicks)}</b></div>
            <div className="dsp-row"><span>Real visitors, bots removed</span><b>{num(s.totalViews)}</b></div>
            <div className="dsp-row"><span>Counted, one per person a day</span><b>{num(s.eligibleViews)}</b></div>
          </section>}
        </aside>
      </div>
    </div>
  );
}

/** A CSV the brand can open in Excel: the campaign summary, then views day by day. */
function downloadReport(c: Campaign, s: Stats) {
  const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    ['Campaign', c.title], ['Link', c.targetUrl], ['Created', new Date(c.createdAt).toISOString().slice(0, 10)],
    ['Target real views', c.viewsTarget], ['Real views delivered', c.task?.eligibleViews ?? 0], ['All clicks', s.clicks], ['Real visitors (bots removed)', s.totalViews],
    ['Budget (Rs)', (c.budgetPaise / 100).toFixed(2)], ...(c.result ? [['Charged (Rs)', (c.result.chargePaise / 100).toFixed(2)], ['Returned to wallet (Rs)', (c.result.returnedPaise / 100).toFixed(2)], ['Delivered (%)', c.result.deliveryPct]] : []),
    ...(c.creator ? [['Shared by', c.creator]] : []),
    [], ['Date', 'Clicks', 'Real views counted'], ...s.byDay.map((d) => [d.day, d.clicks, d.eligible]),
    [], ['What happened to each visit', 'Count'], ...Object.entries(s.reasons).map(([k, n]) => [k === 'eligible' ? 'Counted' : k.replace(/_/g, ' '), n]),
  ].map((r) => r.map(q).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([`\ufeff${lines}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = `${c.title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}-report.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
