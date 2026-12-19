'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Icon, Page, Stat, Tile } from '@/components/ui';

interface Overview {
  waiting: Record<string, number>;
  money: { brandCreditPaise: number; heldForCampaignsPaise: number; owedToCreatorsPaise: number; platformRevenuePaise: number };
  activity: { liveCampaigns: number; creators: number; brands: number; eligibleViewsToday: number };
}
interface Report { traffic: { clicks: number; views: number; eligible: number }; campaignsSubmitted: number; claims: { approved: number; rejected: number; rewardsCreditedPaise: number }; payouts: { count: number; totalPaise: number }; paymentsReceived: { count: number; totalPaise: number }; newRegistrations: { creators: number; brands: number } }

interface Role { role: string }
const split = (rows: Role[] | null, role: string) => (rows ?? []).filter((r) => r.role === role).length;

export default function AdminHome() {
  const o = useApi<Overview>('/admin/overview');
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const r = useApi<Report>(`/admin/reports/${period}`);
  const pending = useApi<Role[]>('/admin/users/pending');
  const toDecide = useApi<Role[]>('/admin/redemptions?status=open');
  const { run, busy } = useAction();
  return (
    <Page title="Overview" icon="chart" sub="What needs you today, and where the money is." actions={<button className="btn sec" disabled={busy} onClick={() => run(() => api('/admin/jobs/run', { body: {} }), 'Housekeeping done').then(o.reload)}>Run daily checks now</button>}>
      <Async state={o}>{(d) => (
        <>
          <div className="band t-plain"><Icon n="users" />People waiting for your decision</div>
          <div className="grid g4">
            <Tile href="/admin/registrations?kind=creator" label="Creators to check" count={split(pending.data, 'creator')} icon="person" tone="creator" />
            <Tile href="/admin/registrations?kind=brand" label="Brands to check" count={split(pending.data, 'brand')} icon="building" tone="brand" />
            <Tile href="/admin/redemptions?kind=creator" label="Creator payout requests" count={split(toDecide.data, 'creator')} icon="wallet" tone="creator" />
            <Tile href="/admin/redemptions?kind=brand" label="Brand refund requests" count={split(toDecide.data, 'brand')} icon="refund" tone="brand" />
          </div>
          <div className="band t-work"><Icon n="tasks" />Work to move forward</div>
          <div className="grid g4">
            <Tile href="/admin/campaigns" label="Campaigns to review" count={d.waiting.campaigns} icon="megaphone" tone="work" />
            <Tile href="/admin/tasks?status=posted" label="Tasks waiting for a creator" count={d.waiting.unassignedTasks} icon="tasks" tone="work" />
            <Tile href="/admin/claims" label="Claims to verify" count={d.waiting.claims} icon="shield" tone="work" />
            <Tile href="/admin/support" label="Open support tickets" count={d.waiting.tickets} icon="help" tone="work" />
          </div>
          <div className="band t-money"><Icon n="bank" />Money</div>
          <div className="grid g4">
            <Tile href="/admin/redemptions?kind=all" label="Approved payouts to send" count={d.waiting.toPay} icon="bank" tone="money" />
            <Stat tone="brand" icon="wallet" label="Credit brands can still spend" value={inr(d.money.brandCreditPaise)} />
            <Stat tone="creator" icon="person" label="Owed to creators" value={inr(d.money.owedToCreatorsPaise)} note="approved, not yet paid out" />
            <Stat tone="money" icon="bank" label="Platform revenue" value={inr(d.money.platformRevenuePaise)} />
          </div>
          <div className="band t-plain"><Icon n="chart" />Activity</div>
          <div className="grid g4">
            <Stat tone="work" icon="megaphone" label="Live campaigns" value={num(d.activity.liveCampaigns)} note={`${inr(d.money.heldForCampaignsPaise)} set aside`} /><Stat tone="creator" icon="person" label="Approved creators" value={num(d.activity.creators)} />
            <Stat tone="brand" icon="building" label="Approved brands" value={num(d.activity.brands)} /><Stat tone="money" icon="eye" label="Counted views, last 24 hours" value={num(d.activity.eligibleViewsToday)} />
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
