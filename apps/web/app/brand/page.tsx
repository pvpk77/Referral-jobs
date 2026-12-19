'use client';
import Link from 'next/link';
import { dateTime, date, inr, num } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Async, Card, Empty, Page, Pill, Progress, Ring, Stat } from '@/components/ui';

interface Wallet { balancePaise: number; heldPaise: number; subscription: null | { plan: string; expiresAt: string; campaignsUsed: number; campaignLimit: number | null; campaignsLeft: number | null }; transactions: { id: string; kind: string; at: string; amountPaise: number }[] }
interface Campaign { id: string; title: string; viewsTarget: number; budgetPaise: number; status: string; rejectionReason: string | null; task: null | { status: string; eligibleViews: number; deadlineAt: string } }

const KIND: Record<string, string> = { plan_purchase: 'Plan purchase', topup: 'Top-up', campaign_hold: 'Budget set aside', hold_release: 'Budget returned', reward_credit: 'Campaign settled', redemption_hold: 'Refund requested', payout: 'Refund paid' };

export default function BrandHome() {
  const wallet = useApi<Wallet>('/brand/wallet');
  const camps = useApi<Campaign[]>('/brand/campaigns');
  return (
    <Page title="Dashboard" icon="home" tone="brand" sub="Your credit, your plan and how your campaigns are doing." actions={<Link className="btn" href="/brand/campaigns/new">New campaign</Link>}>
      <Async state={wallet}>{(w) => (
        <>
          {!w.subscription && <div className="note">You do not have an active plan yet. <Link href="/brand/plans" className="strong">Choose a plan</Link> to start running campaigns.</div>}
          <div className="grid g21">
            <div className="card hero row" style={{ justifyContent: 'space-between', gap: 24, flexWrap: 'wrap' }}>
              <div className="col" style={{ gap: 4 }}><span className="mut">Wallet credit</span><b style={{ fontSize: 38, letterSpacing: '-.03em' }}>{inr(w.balancePaise)}</b><span className="mut">{inr(w.heldPaise)} is set aside for campaigns waiting or running</span></div>
              <Link className="btn w" href="/brand/plans">Top up</Link>
            </div>
            <Card title="Your plan">
              {w.subscription ? (
                <div className="row"><Ring pct={w.subscription.campaignLimit ? (w.subscription.campaignsUsed / w.subscription.campaignLimit) * 100 : 0} label={w.subscription.campaignLimit ? `${w.subscription.campaignsUsed}/${w.subscription.campaignLimit}` : `${w.subscription.campaignsUsed}`} />
                  <div><b>{w.subscription.plan}</b><div className="mut">{w.subscription.campaignsLeft === null ? 'Unlimited campaigns' : `${w.subscription.campaignsLeft} campaigns left`}</div><small className="mut">Valid until {date(w.subscription.expiresAt)}</small></div></div>
              ) : <span className="mut">No active plan</span>}
            </Card>
          </div>
        </>)}
      </Async>
      <Card title="Campaigns" className="pad0">
        <Async state={camps}>{(rows) => rows.length === 0
          ? <Empty title="No campaigns yet" hint="Create one and set a budget. We review it, then match it with a creator." action={<Link className="btn" href="/brand/campaigns/new">Create your first campaign</Link>} />
          : <div className="tw"><table className="tbl"><thead><tr><th>Campaign</th><th>Status</th><th style={{ width: 220 }}>Views delivered</th><th>Budget</th><th /></tr></thead><tbody>
            {rows.map((c) => {
              const got = c.task?.eligibleViews ?? 0; const pct = (got / c.viewsTarget) * 100;
              return (
                <tr key={c.id}><td><b>{c.title}</b>{c.rejectionReason && <div className="err">Rejected: {c.rejectionReason}</div>}</td><td><Pill s={c.status} /></td>
                  <td>{c.task ? <><Progress pct={pct} /><small className="mut">{num(got)} of {num(c.viewsTarget)}</small></> : <span className="mut">{num(c.viewsTarget)} wanted</span>}</td>
                  <td>{inr(c.budgetPaise)}</td><td className="right"><Link className="btn sm sec" href={`/brand/campaigns/${c.id}`}>Details</Link></td></tr>);
            })}</tbody></table></div>}
        </Async>
      </Card>
      <Async state={wallet}>{(w) => (
        <Card title="Recent wallet activity" className="pad0">
          {w.transactions.length === 0 ? <Empty title="Nothing yet" hint="Plan purchases, top-ups and campaign budgets appear here." /> : (
            <div className="tw"><table className="tbl"><tbody>{w.transactions.slice(0, 8).map((t) => (
              <tr key={t.id}><td>{KIND[t.kind] ?? t.kind}</td><td className="mut">{dateTime(t.at)}</td><td className="right strong" style={{ color: t.amountPaise < 0 ? 'var(--bad)' : 'var(--ok)' }}>{t.amountPaise < 0 ? '−' : '+'}{inr(Math.abs(t.amountPaise))}</td></tr>))}</tbody></table></div>)}
        </Card>)}
      </Async>
    </Page>
  );
}
