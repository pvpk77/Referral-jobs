'use client';
import { safeHref } from '@/lib/safe';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Page, Pill, Progress, Stat } from '@/components/ui';

interface Campaign { id: string; title: string; targetUrl: string; category: string | null; viewsTarget: number; budgetPaise: number; status: string; rejectionReason: string | null; task: null | { eligibleViews: number; deadlineAt: string } }
interface Stats { clicks: number; totalViews: number; eligibleViews: number; byDay: { day: string; clicks: number; eligible: number }[]; reasons: Record<string, number> }
const WHY: Record<string, string> = { eligible: 'Counted', duplicate: 'Same person again', bot: 'Automated traffic', geo: 'Outside India', target_met: 'After the target was met', closed: 'After the deadline' };

export default function CampaignDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const list = useApi<Campaign[]>('/brand/campaigns');
  const stats = useApi<Stats>(`/brand/campaigns/${id}/stats`);
  const { run, busy } = useAction();
  return (
    <Page title="Campaign" actions={<Link className="btn sec" href="/brand">Back</Link>}>
      <Async state={list}>{(rows) => {
        const c = rows.find((x) => x.id === id);
        if (!c) return <div className="note bad">Campaign not found.</div>;
        const got = c.task?.eligibleViews ?? 0;
        return (
          <>
            <Card><div className="row wrap"><div><h2 style={{ fontSize: 20 }}>{c.title}</h2><a className="mut" href={safeHref(c.targetUrl)} target="_blank" rel="noreferrer">{c.targetUrl}</a></div><div className="sp" /><Pill s={c.status} />
              {c.status === 'submitted' && <button className="btn danger sm" disabled={busy} onClick={async () => { if (await run(() => api(`/brand/campaigns/${id}/withdraw`, { body: {} }), 'Campaign withdrawn. Your budget is back in your wallet.')) router.replace('/brand'); }}>Withdraw</button>}</div>
              {c.rejectionReason && <div className="note bad" style={{ marginTop: 12 }}>Rejected: {c.rejectionReason}. Your budget has been returned.</div>}
              {c.status === 'submitted' && <div className="note info" style={{ marginTop: 12 }}>Waiting for our team to review. Your budget is set aside until then.</div>}</Card>
            <div className="grid g4">
              <Stat label="Views delivered" value={num(got)} note={`of ${num(c.viewsTarget)} wanted`} />
              <Stat label="Clicks" value={num(stats.data?.clicks)} note="every visit to the link" />
              <Stat label="Real visitors" value={num(stats.data?.totalViews)} note="automated traffic removed" />
              <Stat label="Budget" value={inr(c.budgetPaise)} note="unused part is returned" />
            </div>
            <Card title="Progress"><Progress pct={(got / c.viewsTarget) * 100} /></Card>
            <div className="grid g2">
              <Card title="Visits by day">
                <Async state={stats}>{(s) => s.byDay.length === 0 ? <span className="mut">No visits yet.</span> : (
                  <div className="spark" aria-label="Visits per day">{s.byDay.map((d) => <i key={d.day} title={`${d.day}: ${d.eligible} counted of ${d.clicks}`} className="hot" style={{ height: `${Math.max(4, (d.clicks / Math.max(...s.byDay.map((x) => x.clicks))) * 100)}%` }} />)}</div>)}</Async>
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
