'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ago, daysLeft, inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Icon, Page, Pill, Progress, Stat } from '@/components/ui';
import { BarChart, describeAction, PersonLink, profileHref } from '@/components/adminbits';

interface Rec { id: number; action: string; at: string; actor: string | null; target: string | null; targetUserId: string | null; targetRole: string | null; reason: string | null }
interface Live { id: string; title: string; status: string; viewsTarget: number; eligibleViews: number; deadlineAt: string; rewardPaise: number; brand: string | null; brandId: string; creator: string | null; creatorId: string | null; minDeliveryPct: number }
interface Overview {
  waiting: Record<string, number>;
  money: { receivedPaise: number; brandWalletsPaise: number; heldForCampaignsPaise: number; creatorBalancesPaise: number; beingEarnedPaise: number; paidOutPaise: number; platformRevenuePaise: number };
  activity: { liveCampaigns: number; creators: number; brands: number; eligibleViewsToday: number };
  daily: { day: string; clicks: number; eligible: number }[];
  live: Live[];
  recent: Rec[];
  testTools: boolean;
}
interface Report { traffic: { clicks: number; views: number; eligible: number }; campaignsSubmitted: number; claims: { approved: number; rejected: number; rewardsCreditedPaise: number }; payouts: { count: number; totalPaise: number }; paymentsReceived: { count: number; totalPaise: number }; newRegistrations: { creators: number; brands: number } }

interface Q { href: string; label: string; n: number; icon: string; tone: '' | 'cr' | 'br' | 'mn' }

export default function AdminHome() {
  const o = useApi<Overview>('/admin/overview');
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const r = useApi<Report>(`/admin/reports/${period}`);
  const { run, busy } = useAction();
  return (
    <Page title="Overview" icon="chart" actions={<>{o.data && ['registrations', 'campaigns', 'unassignedTasks', 'claims', 'redemptions', 'toPay', 'tickets'].every((k) => !(o.data!.waiting as Record<string, number | undefined>)[k]) && <span className="okchip"><Icon n="check" />Nothing waiting for you</span>}<button className="btn sec" disabled={busy} onClick={() => run(() => api('/admin/jobs/run', { body: {} }), 'Daily checks done').then(o.reload)}>Run daily checks now</button></>}>
      <Async state={o}>{(d) => {
        const w = d.waiting;
        const queues: Q[] = [
          { href: '/admin/registrations', label: 'Registrations to check', n: w.registrations ?? 0, icon: 'inbox', tone: '' },
          { href: '/admin/campaigns', label: 'Campaigns to review', n: w.campaigns ?? 0, icon: 'megaphone', tone: '' },
          { href: '/admin/tasks?status=posted', label: 'Tasks to assign', n: w.unassignedTasks ?? 0, icon: 'tasks', tone: '' },
          { href: '/admin/claims', label: 'Claims to verify', n: w.claims ?? 0, icon: 'shield', tone: '' },
          { href: '/admin/redemptions', label: 'Payout requests to decide', n: w.redemptions ?? 0, icon: 'wallet', tone: 'mn' },
          { href: '/admin/redemptions', label: 'Approved, ready to pay', n: w.toPay ?? 0, icon: 'bank', tone: 'mn' },
          { href: '/admin/support', label: 'Open support tickets', n: w.tickets ?? 0, icon: 'help', tone: '' },
        ].sort((a, b) => Number(b.n > 0) - Number(a.n > 0)) as Q[];
        const hot = queues.filter((q) => q.n > 0);
        return (
          <>
            {hot.length > 0 && (
              <div className="queue">{hot.map((q) => (
                <Link key={q.label} href={q.href} className={`qi ${q.tone} hot`}>
                  <span className="n">{q.n}</span><span style={{ flex: 1 }}>{q.label}</span><span className="ic3"><Icon n={q.icon} /></span>
                </Link>))}
              </div>)}

            <Card title="Running now" actions={<Link href="/admin/tasks" className="strong" style={{ color: 'var(--pri)' }}>All tasks</Link>} className="pad0">
              {d.live.length === 0 ? <div className="emptyrow">No task is running. Approve a campaign and assign a creator to start one.</div> : (
                <div className="tw"><table className="tbl">
                  <thead><tr><th>Campaign</th><th>Brand</th><th>Creator</th><th>Progress</th><th>Time left</th><th>Reward</th></tr></thead>
                  <tbody>{d.live.map((t) => { const pct = Math.min(100, Math.floor((t.eligibleViews * 100) / t.viewsTarget)); return (
                    <tr key={t.id}>
                      <td><Link href={`/admin/tasks?status=${t.status === 'target_reached' ? 'target_reached' : t.status === 'claim_requested' ? 'claim_requested' : 'active'}`} className="strong">{t.title}</Link><div><Pill s={t.status} /></div></td>
                      <td>{t.brand && <PersonLink id={t.brandId} role="brand" name={t.brand} size={28} />}</td>
                      <td>{t.creator && t.creatorId ? <PersonLink id={t.creatorId} role="creator" name={t.creator} size={28} /> : <span className="mut">None</span>}</td>
                      <td style={{ minWidth: 170 }}><Progress pct={pct} /><small className="mut">{num(t.eligibleViews)} of {num(t.viewsTarget)}, {pct}%</small></td>
                      <td>{daysLeft(t.deadlineAt).text}</td>
                      <td className="strong">{inr(t.rewardPaise)}</td>
                    </tr>); })}</tbody></table></div>)}
            </Card>

            <div className="mgrid">
              <section className="mcol mb"><header><span className="ic3"><Icon n="building" /></span><h3>Brands</h3></header>
                <div className="mrow"><span>Paid in so far</span><b>{inr(d.money.receivedPaise)}</b></div>
                <div className="mrow"><span>Unspent credit<small>Sitting in brand wallets</small></span><b>{inr(d.money.brandWalletsPaise)}</b></div>
                <div className="mrow"><span>Reserved for campaigns<small>Set aside until each one ends</small></span><b>{inr(d.money.heldForCampaignsPaise)}</b></div>
              </section>
              <section className="mcol mc"><header><span className="ic3"><Icon n="person" /></span><h3>Creators</h3></header>
                <div className="mrow"><span>Earning now<small>Rewards on tasks still running</small></span><b>{inr(d.money.beingEarnedPaise)}</b></div>
                <div className="mrow"><span>Approved, not yet paid<small>What you owe creators today</small></span><b>{inr(d.money.creatorBalancesPaise)}</b></div>
                <div className="mrow"><span>Paid out so far</span><b>{inr(d.money.paidOutPaise)}</b></div>
              </section>
              <section className="mcol mp"><header><span className="ic3"><Icon n="bank" /></span><h3>Platform</h3></header>
                <div className="mrow big"><span>Earned so far<small>Brand charge minus creator reward, on approved claims</small></span><b>{inr(d.money.platformRevenuePaise)}</b></div>
                <div className="mrow"><span>Live campaigns</span><b>{num(d.activity.liveCampaigns)}</b></div>
                <div className="mrow"><span>Approved creators and brands</span><b>{num(d.activity.creators)} and {num(d.activity.brands)}</b></div>
              </section>
            </div>
            <div className="two">
              <Card title="Views, last 14 days" actions={<small className="mut">{num(d.activity.eligibleViewsToday)} counted in the last 24 hours</small>}>
                <BarChart data={d.daily.map((x) => ({ label: x.day, a: x.clicks, b: x.eligible }))} />
              </Card>
              <Card title="Recent activity" actions={<Link href="/admin/audit" className="strong" style={{ color: 'var(--pri)' }}>See all</Link>}>
                {d.recent.length === 0 ? <p className="mut" style={{ margin: 0 }}>Nothing yet.</p> : (
                  <div className="feed scroll">{d.recent.map((e) => { const a = describeAction(e.action); const self = e.target && e.target === e.actor; return (
                    <div key={e.id} className="fi"><span className={`ic2 ac-${a.icon}`}><Icon n={a.icon} /></span>
                      <div><div><b>{e.actor ?? 'System'}</b> {a.verb} {!self && e.target && (e.targetUserId && e.targetRole ? <Link href={profileHref(e.targetRole, e.targetUserId)} className="strong" style={{ color: 'var(--pri)' }}>{e.target}</Link> : <b>{e.action === 'setting.update' ? e.target.replace(/_paise$/, '').replace(/_/g, ' ') : e.target}</b>)}</div><small>{ago(e.at)}</small></div>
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
