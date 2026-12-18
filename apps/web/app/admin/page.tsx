'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Page, Stat } from '@/components/ui';

interface Overview {
  waiting: Record<string, number>;
  money: { brandCreditPaise: number; heldForCampaignsPaise: number; owedToCreatorsPaise: number; platformRevenuePaise: number };
  activity: { liveCampaigns: number; creators: number; brands: number; eligibleViewsToday: number };
}
interface Report { traffic: { clicks: number; views: number; eligible: number }; campaignsSubmitted: number; claims: { approved: number; rejected: number; rewardsCreditedPaise: number }; payouts: { count: number; totalPaise: number }; paymentsReceived: { count: number; totalPaise: number }; newRegistrations: { creators: number; brands: number } }

const TODO: [string, string, string][] = [
  ['registrations', 'New registrations to check', '/admin/registrations'], ['campaigns', 'Campaigns to review', '/admin/campaigns'],
  ['unassignedTasks', 'Tasks waiting for a creator', '/admin/tasks'], ['claims', 'Claims to verify', '/admin/claims'],
  ['redemptions', 'Payout requests to decide', '/admin/redemptions'], ['toPay', 'Approved payouts to send', '/admin/redemptions'], ['tickets', 'Open support tickets', '/admin/support'],
];

export default function AdminHome() {
  const o = useApi<Overview>('/admin/overview');
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const r = useApi<Report>(`/admin/reports/${period}`);
  const { run, busy } = useAction();
  return (
    <Page title="Overview" sub="What needs you today, and where the money is." actions={<button className="btn sec" disabled={busy} onClick={() => run(() => api('/admin/jobs/run', { body: {} }), 'Housekeeping done').then(o.reload)}>Run daily checks now</button>}>
      <Async state={o}>{(d) => (
        <>
          <Card title="Needs attention">
            <div className="grid g4">{TODO.map(([k, label, href]) => (
              <Link key={k} href={href} className="card flat stat" style={{ borderColor: d.waiting[k] ? '#FCD34D' : undefined }}><b>{d.waiting[k]}</b><small>{label}</small></Link>))}</div>
          </Card>
          <div className="grid g4">
            <Stat label="Brand credit held for brands" value={inr(d.money.brandCreditPaise)} note="what brands can still spend" />
            <Stat label="Set aside for campaigns" value={inr(d.money.heldForCampaignsPaise)} />
            <Stat label="Owed to creators" value={inr(d.money.owedToCreatorsPaise)} note="approved, not yet paid out" />
            <Stat label="Platform revenue" value={inr(d.money.platformRevenuePaise)} />
          </div>
          <div className="grid g4">
            <Stat label="Live campaigns" value={num(d.activity.liveCampaigns)} /><Stat label="Approved creators" value={num(d.activity.creators)} />
            <Stat label="Approved brands" value={num(d.activity.brands)} /><Stat label="Counted views, last 24 hours" value={num(d.activity.eligibleViewsToday)} />
          </div>
        </>)}
      </Async>
      <Card title="Report" actions={<div className="seg">{(['daily', 'weekly', 'monthly'] as const).map((p) => <button key={p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{p === 'daily' ? 'Last 24 hours' : p === 'weekly' ? 'Last 7 days' : 'This month'}</button>)}</div>}>
        <Async state={r}>{(x) => (
          <div className="grid g3">
            <div className="col" style={{ gap: 4 }}><b>Traffic</b><span>{num(x.traffic.clicks)} clicks</span><span>{num(x.traffic.views)} real visitors</span><span>{num(x.traffic.eligible)} counted views</span></div>
            <div className="col" style={{ gap: 4 }}><b>Money in and out</b><span>{inr(x.paymentsReceived.totalPaise)} received ({x.paymentsReceived.count} payments)</span><span>{inr(x.claims.rewardsCreditedPaise)} rewards approved</span><span>{inr(x.payouts.totalPaise)} paid to creators ({x.payouts.count})</span></div>
            <div className="col" style={{ gap: 4 }}><b>Activity</b><span>{x.campaignsSubmitted} campaigns submitted</span><span>{x.claims.approved} claims approved, {x.claims.rejected} rejected</span><span>{x.newRegistrations.creators} new creators, {x.newRegistrations.brands} new brands</span></div>
          </div>)}
        </Async>
      </Card>
    </Page>
  );
}
