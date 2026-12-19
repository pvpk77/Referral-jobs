'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ago, inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Icon, Page, Stat } from '@/components/ui';
import { BarChart, describeAction, profileHref } from '@/components/adminbits';

interface Rec { id: number; action: string; at: string; actor: string | null; target: string | null; targetUserId: string | null; targetRole: string | null; reason: string | null }
interface Overview {
  waiting: Record<string, number>;
  money: { brandCreditPaise: number; heldForCampaignsPaise: number; owedToCreatorsPaise: number; platformRevenuePaise: number };
  activity: { liveCampaigns: number; creators: number; brands: number; eligibleViewsToday: number };
  daily: { day: string; clicks: number; eligible: number }[];
  recent: Rec[];
}
interface Report { traffic: { clicks: number; views: number; eligible: number }; campaignsSubmitted: number; claims: { approved: number; rejected: number; rewardsCreditedPaise: number }; payouts: { count: number; totalPaise: number }; paymentsReceived: { count: number; totalPaise: number }; newRegistrations: { creators: number; brands: number } }

interface Q { href: string; label: string; n: number; icon: string; tone: '' | 'cr' | 'br' | 'mn' }

export default function AdminHome() {
  const o = useApi<Overview>('/admin/overview');
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const r = useApi<Report>(`/admin/reports/${period}`);
  const { run, busy } = useAction();
  return (
    <Page title="Overview" icon="chart" actions={<button className="btn sec" disabled={busy} onClick={() => run(() => api('/admin/jobs/run', { body: {} }), 'Daily checks done').then(o.reload)}>Run daily checks now</button>}>
      <Async state={o}>{(d) => {
        const w = d.waiting;
        const queues: Q[] = [
          { href: '/admin/registrations', label: 'Registrations to check', n: w.registrations ?? 0, icon: 'inbox', tone: '' },
          { href: '/admin/campaigns', label: 'Campaigns to review', n: w.campaigns ?? 0, icon: 'megaphone', tone: '' },
          { href: '/admin/tasks', label: 'Tasks to assign', n: w.unassignedTasks ?? 0, icon: 'tasks', tone: '' },
          { href: '/admin/claims', label: 'Claims to verify', n: w.claims ?? 0, icon: 'shield', tone: '' },
          { href: '/admin/redemptions', label: 'Payout requests to decide', n: w.redemptions ?? 0, icon: 'wallet', tone: 'mn' },
          { href: '/admin/redemptions', label: 'Approved, ready to pay', n: w.toPay ?? 0, icon: 'bank', tone: 'mn' },
          { href: '/admin/support', label: 'Open support tickets', n: w.tickets ?? 0, icon: 'help', tone: '' },
        ].sort((a, b) => Number(b.n > 0) - Number(a.n > 0)) as Q[];
        const hot = queues.filter((q) => q.n > 0);
        return (
          <>
            <div className="queue">{queues.map((q) => (
              <Link key={q.label} href={q.href} className={`qi ${q.tone}${q.n > 0 ? ' hot' : ' zero'}`}>
                <span className="n">{q.n}</span><span style={{ flex: 1 }}>{q.label}</span><span className="ic3"><Icon n={q.icon} /></span>
              </Link>))}
            </div>
            {hot.length === 0 && <div className="note info">Nothing is waiting for you.</div>}
            <div className="grid g4">
              <Stat tone="brand" icon="wallet" label="Credit brands can spend" value={inr(d.money.brandCreditPaise)} note={`${inr(d.money.heldForCampaignsPaise)} set aside for campaigns`} />
              <Stat tone="creator" icon="person" label="Owed to creators" value={inr(d.money.owedToCreatorsPaise)} note={`${num(d.activity.creators)} approved creators`} />
              <Stat tone="money" icon="bank" label="Platform revenue" value={inr(d.money.platformRevenuePaise)} />
              <Stat tone="work" icon="megaphone" label="Live campaigns" value={num(d.activity.liveCampaigns)} note={`${num(d.activity.brands)} approved brands`} />
            </div>
            <div className="two">
              <Card title="Views, last 14 days" actions={<small className="mut">{num(d.activity.eligibleViewsToday)} counted in the last 24 hours</small>}>
                <BarChart data={d.daily.map((x) => ({ label: x.day, a: x.clicks, b: x.eligible }))} />
              </Card>
              <Card title="Recent activity" actions={<Link href="/admin/audit" className="strong" style={{ color: 'var(--pri)' }}>See all</Link>}>
                {d.recent.length === 0 ? <p className="mut" style={{ margin: 0 }}>Nothing yet.</p> : (
                  <div className="feed">{d.recent.map((e) => { const a = describeAction(e.action); return (
                    <div key={e.id} className="fi"><span className="ic2"><Icon n={a.icon} /></span>
                      <div><div><b>{e.actor ?? 'System'}</b> {a.verb} {e.target && (e.targetUserId && e.targetRole ? <Link href={profileHref(e.targetRole, e.targetUserId)} className="strong" style={{ color: 'var(--pri)' }}>{e.target}</Link> : <b>{e.target}</b>)}</div><small>{ago(e.at)}</small></div>
                    </div>); })}</div>)}
              </Card>
            </div>
          </>); }}
      </Async>
      <Card title="Report" actions={<div className="seg">{(['daily', 'weekly', 'monthly'] as const).map((p) => <button key={p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{p === 'daily' ? 'Last 24 hours' : p === 'weekly' ? 'Last 7 days' : 'This month'}</button>)}</div>}>
        <Async state={r}>{(x) => (
          <div className="grid g4">
            <Stat tone="money" icon="eye" label="Counted views" value={num(x.traffic.eligible)} note={`${num(x.traffic.clicks)} clicks, ${num(x.traffic.views)} real visitors`} />
            <Stat tone="brand" icon="wallet" label="Payments received" value={inr(x.paymentsReceived.totalPaise)} note={`${x.paymentsReceived.count} payments`} />
            <Stat tone="creator" icon="star" label="Rewards approved" value={inr(x.claims.rewardsCreditedPaise)} note={`${x.claims.approved} approved, ${x.claims.rejected} rejected. Paid out ${inr(x.payouts.totalPaise)}`} />
            <Stat tone="work" icon="inbox" label="New registrations" value={num(x.newRegistrations.creators + x.newRegistrations.brands)} note={`${x.newRegistrations.creators} creators, ${x.newRegistrations.brands} brands. ${x.campaignsSubmitted} campaigns`} />
          </div>)}
        </Async>
      </Card>
    </Page>
  );
}
