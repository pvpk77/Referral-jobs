'use client';
import Link from 'next/link';
import { dateTime, date, daysLeft, inr, num } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Async, Card, Empty, Icon, Page, Pill, Progress, Steps, type StepItem } from '@/components/ui';

interface Wallet { balancePaise: number; heldPaise: number; subscription: null | { plan: string; expiresAt: string; campaignsUsed: number; campaignLimit: number | null; campaignsLeft: number | null }; transactions: { id: string; kind: string; at: string; amountPaise: number }[] }
interface Campaign { id: string; title: string; viewsTarget: number; budgetPaise: number; status: string; rejectionReason: string | null; task: null | { status: string; eligibleViews: number; deadlineAt: string } }

const KIND: Record<string, string> = { plan_purchase: 'Plan purchase', topup: 'Top-up', campaign_hold: 'Budget set aside', hold_release: 'Budget returned', reward_credit: 'Campaign settled', redemption_hold: 'Refund requested', payout: 'Refund paid' };
const IN: Record<string, boolean> = { plan_purchase: true, topup: true, hold_release: true };

/** What is happening to this campaign and what the brand should do, in plain words. */
function guide(c: Campaign): string {
  if (c.status === 'rejected') return 'Not approved. Your budget went back to your wallet. You can edit and submit a new campaign.';
  if (c.status === 'submitted') return 'Waiting for our team to review it. This usually takes a day.';
  if (c.status === 'approved' && !c.task) return 'Approved. We are matching it with a creator.';
  if (c.task?.status === 'posted') return 'Approved. We are matching it with a creator.';
  if (c.task?.status === 'assigned' || c.task?.status === 'in_progress') return 'A creator is sharing your link. Views are being counted.';
  if (c.task?.status === 'target_reached' || c.task?.status === 'claim_requested') return 'Target reached. We are checking the traffic before settling.';
  if (c.status === 'completed') return 'Finished. Your final charge is in the campaign details.';
  if (c.status === 'cancelled') return 'Withdrawn. Your budget went back to your wallet.';
  return '';
}

export default function BrandHome() {
  const wallet = useApi<Wallet>('/brand/wallet');
  const camps = useApi<Campaign[]>('/brand/campaigns');

  const steps = (w: Wallet, n: number, live: number): StepItem[] => {
    const hasPlan = !!w.subscription;
    const funded = hasPlan && w.balancePaise + w.heldPaise > 0;
    const items = [hasPlan, funded, n > 0, live > 0];
    const first = items.findIndex((x) => !x);
    return ['Choose a plan', 'Credit in wallet', 'Create a campaign', 'Campaign goes live'].map((label, i) => ({ label, state: items[i] ? 'done' : i === first ? 'now' : 'todo' }));
  };

  return (
    <Page title="Dashboard" icon="home" tone="brand" sub="Your credit, your plan and how your campaigns are doing." actions={<Link className="btn" href="/brand/campaigns/new"><Icon n="plus" />New campaign</Link>}>
      <Async state={wallet}>{(w) => (
        <>
          <section className="card hero t-brand" aria-label="Wallet">
            <div className="hero-top">
              <div><span className="lbl">Wallet credit you can spend</span><div className="big">{inr(w.balancePaise)}</div></div>
              <div className="hero-act"><Link className="btn w" href="/brand/plans">{w.subscription ? 'Add credit' : 'Choose a plan'}</Link><Link className="btn ghost" href="/brand/campaigns/new">New campaign</Link></div>
            </div>
            <div className="minis">
              <div className="mini"><small>Set aside for campaigns</small><b>{inr(w.heldPaise)}</b></div>
              <div className="mini"><small>Plan</small><b>{w.subscription?.plan ?? 'None yet'}</b></div>
              <div className="mini"><small>Campaigns left</small><b>{w.subscription ? (w.subscription.campaignsLeft === null ? 'Unlimited' : w.subscription.campaignsLeft) : '0'}</b></div>
              <div className="mini"><small>Plan valid until</small><b>{w.subscription ? date(w.subscription.expiresAt) : '—'}</b></div>
            </div>
          </section>
          <Async state={camps}>{(rows) => {
            const live = rows.filter((c) => c.status === 'live' || c.task?.status === 'in_progress').length;
            const done = rows.length > 0 && live > 0 && w.subscription;
            return done ? null : (
              <Card title="Get your first campaign live">
                <div className="col" style={{ gap: 16 }}><Steps tone="brand" items={steps(w, rows.length, live)} />
                  {!w.subscription && <div className="tip"><Icon n="flag" /><span>Start with a plan. Its price becomes wallet credit that you spend on campaigns. <Link href="/brand/plans" className="strong" style={{ color: 'var(--br)' }}>See plans</Link></span></div>}</div>
              </Card>);
          }}</Async>
        </>)}
      </Async>
      <Async state={camps}>{(rows) => rows.length === 0
        ? <Card title="Campaigns"><Empty title="No campaigns yet" hint="Create one and set a budget. We review it, then match it with a creator." action={<Link className="btn" href="/brand/campaigns/new">Create your first campaign</Link>} /></Card>
        : (
          <>
            <div className="band t-brand"><Icon n="megaphone" />Your campaigns ({rows.length})</div>
            <div className="grid g2">{rows.map((c) => {
              const got = c.task?.eligibleViews ?? 0; const pct = Math.min(100, (got / c.viewsTarget) * 100);
              const dl = c.task && ['assigned', 'in_progress'].includes(c.task.status) ? daysLeft(c.task.deadlineAt) : null;
              return (
                <article key={c.id} className="card ccard">
                  <div className="row" style={{ alignItems: 'flex-start' }}><h2 style={{ flex: 1 }}>{c.title}</h2><Pill s={c.status} /></div>
                  {c.task ? <div><div className="tc-views"><b>{num(got)}</b><span className="mut">of {num(c.viewsTarget)} views</span><span className="pct">{Math.round(pct)}%</span></div><div style={{ marginTop: 8 }}><Progress pct={pct} /></div></div>
                    : <div className="mut">Target: {num(c.viewsTarget)} views</div>}
                  <div className="meta"><span>Budget <b>{inr(c.budgetPaise)}</b></span>{dl && <span><Icon n="clock" /> <b>{dl.text}</b></span>}</div>
                  <div className={`note ${c.status === 'rejected' ? 'bad' : 'info'}`}>{guide(c)}{c.rejectionReason && <><br /><b>Reason:</b> {c.rejectionReason}</>}</div>
                  <Link className="btn sec sm" href={`/brand/campaigns/${c.id}`}>View details</Link>
                </article>);
            })}</div>
          </>)}
      </Async>
      <Async state={wallet}>{(w) => (
        <Card title="Recent wallet activity" className="pad0">
          {w.transactions.length === 0 ? <Empty title="Nothing yet" hint="Plan purchases, top-ups and campaign budgets appear here." /> : (
            <div>{w.transactions.slice(0, 8).map((t) => { const inn = t.amountPaise >= 0 || IN[t.kind]; return (
              <div key={t.id} className={`txn ${inn ? 'in' : 'out'}`}><span className="ic2"><Icon n={inn ? 'plus' : 'arrow'} /></span><div><b>{KIND[t.kind] ?? t.kind}</b><div className="mut">{dateTime(t.at)}</div></div><span className="amt">{inn ? '+' : '−'}{inr(Math.abs(t.amountPaise))}</span></div>); })}</div>)}
        </Card>)}
      </Async>
    </Page>
  );
}
