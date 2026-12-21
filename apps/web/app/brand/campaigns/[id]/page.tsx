'use client';
import { safeHref } from '@/lib/safe';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { date, inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Avatar, Async, Card, Icon, Img, Page, Pill, Progress, Stat, Steps, type StepItem } from '@/components/ui';
import { BarChart } from '@/components/adminbits';
import type { BrandCampaign } from '@/lib/brand';

type Campaign = BrandCampaign & { preferred?: { id: string; name: string; avatarUrl: string | null }[] };
interface Stats { clicks: number; totalViews: number; eligibleViews: number; byDay: { day: string; clicks: number; eligible: number }[]; reasons: Record<string, number> }
function timeline(c: Campaign): StepItem[] {
  const t = c.task?.status;
  const at = c.status === 'rejected' || c.status === 'cancelled' ? -1 : c.status === 'completed' || t === 'approved' ? 4 : t === 'target_reached' || t === 'claim_requested' ? 3 : t === 'in_progress' || t === 'assigned' ? 2 : c.status === 'approved' || t === 'posted' ? 1 : 0;
  const labels = ['Sent for review', 'Approved', 'Creator sharing', 'Checking traffic', 'Settled'];
  const notes = ['We check it', 'Matching a creator', 'Views are counting', 'Before we charge', 'Unused budget returned'];
  return labels.map((label, i) => ({ label, note: notes[i], state: at < 0 ? (i === 0 ? 'done' : 'todo') : i < at ? 'done' : i === at ? 'now' : 'todo' }));
}
const WHY: Record<string, string> = { eligible: 'Counted', duplicate: 'Same person again', bot: 'Automated traffic', geo: 'Outside the allowed countries', target_met: 'After the target was met', closed: 'After the deadline' };

export default function CampaignDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const list = useApi<Campaign[]>('/brand/campaigns');
  const stats = useApi<Stats>(`/brand/campaigns/${id}/stats`);
  const { run, busy } = useAction();
  return (
    <Page title="Campaign" icon="megaphone" tone="brand" actions={<Link className="btn sec" href="/brand">Back</Link>}>
      <Async state={list} sk="detail">{(rows) => {
        const c = rows.find((x) => x.id === id);
        if (!c) return <div className="note bad">Campaign not found.</div>;
        const got = c.task?.eligibleViews ?? 0;
        return (
          <>
            <Card>
              <div className="col" style={{ gap: 14 }}>
                <div className="row wrap" style={{ gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 220 }}><h2 style={{ fontSize: 20, margin: 0 }}>{c.title}</h2><a className="mut" href={safeHref(c.targetUrl)} target="_blank" rel="noreferrer">{c.targetUrl}</a><div><small className="mut">{[c.category, `created ${date(c.createdAt)}`].filter(Boolean).join(' · ')}</small></div></div>
                  <Pill s={c.status} />
                  {c.status === 'submitted' && <button className="btn danger sm" disabled={busy} onClick={async () => { if (await run(() => api(`/brand/campaigns/${id}/withdraw`, { body: {} }), 'Campaign withdrawn. Nothing was charged.')) router.replace('/brand'); }}>Withdraw</button>}
                  {['completed', 'rejected', 'cancelled'].includes(c.status) && <Link className="btn sm" href={`/brand/campaigns/new?from=${c.id}`}>{c.status === 'completed' ? 'Run again' : 'Edit and resubmit'}</Link>}
                </div>
                {c.task && <div><div className="tc-views"><b>{num(got)}</b><span className="mut">of {num(c.viewsTarget)} views delivered</span><span className="pct">{Math.min(100, Math.round((got / c.viewsTarget) * 100))}%</span></div><div style={{ marginTop: 10 }}><Progress pct={(got / c.viewsTarget) * 100} /></div></div>}
                {(c.preferred?.length ?? 0) > 0 && <div className="asked"><small className="mut">Creators you requested</small><div className="avs">{c.preferred!.map((p) => <Link key={p.id} href={`/brand/creators/${p.id}`} title={p.name}><Avatar role="creator" name={p.name} size={32} src={p.avatarUrl} /></Link>)}</div></div>}
                {c.rejectionReason && <div className="note bad">Rejected: {c.rejectionReason}. Nothing was charged.</div>}
                {c.status === 'submitted' && <div className="note info">Waiting for our team to review. Your offer stays reserved in your wallet until then.</div>}
                {(c.description || c.imageUrl) && <div className="brief">{c.imageUrl && <Img src={c.imageUrl} alt="Campaign picture" />}{c.description && <div className="caption"><small className="mut">Your note to creators</small><p>{c.description}</p></div>}</div>}
              </div>
            </Card>
            {c.result && (
              <Card title="Final result">
                <div className="grid g4">
                  <Stat label="Delivered" value={`${c.result.deliveryPct}%`} note={`${num(got)} of ${num(c.viewsTarget)} views`} />
                  <Stat label="You were charged" value={inr(c.result.chargePaise)} note="for views delivered" />
                  <Stat label="Released back" value={inr(c.result.returnedPaise)} note="the undelivered part, not charged" />
                  <Stat label="Budget set" value={inr(c.budgetPaise)} />
                </div>
              </Card>)}
            {!['rejected', 'cancelled'].includes(c.status) && <Card title="Where your campaign is"><Steps tone="brand" items={timeline(c)} />{c.task && <small className="mut" style={{ display: 'block', marginTop: 12 }}><Icon n="clock" /> Creator deadline: {date(c.task.deadlineAt)}</small>}</Card>}
            <div className="grid g3">
              <Stat label="Clicks" value={num(stats.data?.clicks)} note="every visit to the link" />
              <Stat label="Real visitors" value={num(stats.data?.totalViews)} note="automated traffic removed" />
              <Stat label="Counted views" value={num(stats.data?.eligibleViews)} note="one per person per day" />
            </div>
            <div className="grid g2">
              <Card title="Visits by day">
                <Async state={stats} sk="block">{(s) => s.byDay.length === 0 ? <span className="mut">No visits yet.</span> : <BarChart data={s.byDay.slice(-14).map((d) => ({ label: d.day, a: d.clicks, b: d.eligible }))} />}</Async>
              </Card>
              <Card title="What happened to each visit">
                <Async state={stats}>{(s) => <div className="col" style={{ gap: 6 }}>{Object.entries(s.reasons).map(([k, n]) => <div key={k} className="row"><span>{WHY[k] ?? k}</span><div className="sp" /><b>{num(n)}</b></div>)}{Object.keys(s.reasons).length === 0 && <span className="mut">No visits yet.</span>}</div>}</Async>
              </Card>
            </div>
          </>);
      }}</Async>
    </Page>
  );
}
