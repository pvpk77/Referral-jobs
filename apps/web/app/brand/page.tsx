'use client';
import Link from 'next/link';
import { date, daysLeft, inr, num } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { bucket, guide, type BrandCampaign } from '@/lib/brand';
import { Clip } from '@/components/Clip';
import { Async, Card, CountUp, Empty, Icon, Page, Pill, Progress, Stat, Steps, type StepItem } from '@/components/ui';

export interface Wallet { balancePaise: number; heldPaise: number; subscription: null | { plan: string; expiresAt: string; campaignsUsed: number; campaignLimit: number | null; campaignsLeft: number | null }; transactions: { id: string; kind: string; at: string; amountPaise: number; note?: string | null }[] }

export default function BrandHome() {
  const wallet = useApi<Wallet>('/brand/wallet');
  const camps = useApi<BrandCampaign[]>('/brand/campaigns');

  const row = (c: BrandCampaign) => {
    const got = c.task?.eligibleViews ?? 0; const pct = Math.min(100, Math.floor((got * 100) / c.viewsTarget));
    const dl = c.task && ['assigned', 'in_progress'].includes(c.task.status) ? daysLeft(c.task.deadlineAt) : null;
    return (
      <article key={c.id} className="card trow br">
        <span className="tc-ic br"><Icon n="megaphone" /></span>
        <div className="tr-main">
          <div className="tr-t"><Link href={`/brand/campaigns/${c.id}`}><h2>{c.title}</h2></Link><Pill s={c.status} />{dl && <Pill s={dl.text} tone={dl.tone === 'neutral' ? 'neutral' : dl.tone} />}</div>
          <small className="mut">{guide(c)}{c.rejectionReason ? ` Reason: ${c.rejectionReason}` : ''}</small>
          {c.task && <div className="tr-bar"><Progress pct={pct} /><small><b>{num(got)}</b> of {num(c.viewsTarget)} views</small></div>}
        </div>
        <div className="tr-side">
          <div className="tr-rw"><small>Budget</small><b>{inr(c.budgetPaise)}</b></div>
          <Link className="btn sec" href={`/brand/campaigns/${c.id}`}>Open</Link>
        </div>
      </article>
    );
  };

  return (
    <Page title="Dashboard" icon="home" tone="brand" actions={<Link className="btn" href="/brand/campaigns/new"><Icon n="plus" />New campaign</Link>}>
      <Async state={wallet} sk="stats">{(w) => {
        const days = w.subscription ? Math.ceil((new Date(w.subscription.expiresAt).getTime() - Date.now()) / 86400_000) : null;
        return (
          <>
            <section className="card hero t-brand" aria-label="Wallet">
              <div className="hero-top">
                <div><span className="lbl">Wallet</span><div className="big"><CountUp value={w.balancePaise + w.heldPaise} format={inr} step={100} /></div></div>
                <div className="hero-act"><Link className="btn w" href="/brand/plans">{w.subscription ? 'Add credit' : 'Choose a plan'}</Link><Link className="btn ghost" href="/brand/plans#history">Wallet history</Link></div>
              </div>
              <div className="minis">
                <div className="mini"><small>Free to use</small><b>{inr(w.balancePaise)}</b></div>
                <div className="mini"><small>Reserved for running campaigns</small><b>{inr(w.heldPaise)}</b></div>
                <div className="mini"><small>{w.subscription ? `${w.subscription.plan} plan, campaigns left` : 'Plan'}</small><b>{w.subscription ? (w.subscription.campaignsLeft === null ? 'Unlimited' : w.subscription.campaignsLeft) : 'None yet'}</b></div>
              </div>
            </section>
            {w.subscription && w.balancePaise === 0 && <div className="note warn">{w.heldPaise > 0 ? 'Everything in your wallet is reserved for running campaigns.' : 'Your wallet is empty.'} <Link href="/brand/plans" className="strong">Add credit</Link> to start another campaign.</div>}
            {days !== null && days <= 14 && <div className="note warn">Your {w.subscription!.plan} plan ends on {date(w.subscription!.expiresAt)} ({days <= 0 ? 'today' : `in ${days} ${days === 1 ? 'day' : 'days'}`}). <Link href="/brand/plans" className="strong">Renew or upgrade</Link></div>}
          </>);
      }}</Async>
      <Async state={camps} sk="cards">{(rows) => {
        const running = rows.filter((c) => bucket(c) === 'running');
        const review = rows.filter((c) => bucket(c) === 'review');
        const finished = rows.filter((c) => bucket(c) === 'finished');
        const views = rows.reduce((s, c) => s + (c.task?.eligibleViews ?? 0), 0);
        const spent = rows.reduce((s, c) => s + (c.result?.chargePaise ?? 0), 0);
        if (rows.length === 0) return <FirstCampaign wallet={wallet.data} />;
        return (
          <>
            <div className="grid g4">
              <Stat label="Running now" value={running.length} icon="megaphone" tone="brand" />
              <Stat label="In review" value={review.length} icon="clock" />
              <Stat label="Views delivered" value={num(views)} icon="eye" />
              <Stat label="Spent so far" value={inr(spent)} icon="wallet" />
            </div>
            {review.length > 0 && <><div className="band t-work"><Icon n="clock" />In review ({review.length})</div><div className="stack">{review.map(row)}</div></>}
            {running.length > 0 && <><div className="band t-brand"><Icon n="megaphone" />Running ({running.length})</div><div className="stack">{running.map(row)}</div></>}
            {running.length + review.length === 0 && <Card><Empty art="empty-campaigns" title="Nothing running right now" hint="Start a new campaign, or run a finished one again." action={<Link className="btn" href="/brand/campaigns/new">New campaign</Link>} /></Card>}
            {finished.length > 0 && (
              <>
                <div className="band t-plain"><Icon n="check" />Finished ({finished.length})</div>
                <Card className="pad0"><div className="tw"><table className="tbl">
                  <thead><tr><th>Campaign</th><th>Outcome</th><th className="hm">Delivered</th><th className="right">Charged</th><th className="right hm">Returned</th><th /></tr></thead>
                  <tbody>{finished.map((c) => (
                    <tr key={c.id}><td><Link href={`/brand/campaigns/${c.id}`} className="strong">{c.title}</Link></td>
                      <td><Pill s={c.status} />{c.rejectionReason && <div><small className="mut">{c.rejectionReason}</small></div>}</td>
                      <td className="hm">{c.result ? `${c.result.deliveryPct}%` : '—'}</td>
                      <td className="right strong">{c.result ? inr(c.result.chargePaise) : '₹0'}</td>
                      <td className="right hm">{c.result ? inr(c.result.returnedPaise) : inr(c.budgetPaise)}</td>
                      <td className="right"><Link className="btn sm sec" href={`/brand/campaigns/new?from=${c.id}`}>{c.status === 'completed' ? 'Run again' : 'Edit and resubmit'}</Link></td></tr>))}</tbody></table></div></Card>
              </>)}
          </>);
      }}</Async>
    </Page>
  );
}

function FirstCampaign({ wallet }: { wallet: Wallet | null }) {
  const has = !!wallet?.subscription;
  const funded = has && (wallet!.balancePaise + wallet!.heldPaise) > 0;
  const items = [has, funded, false, false];
  const first = items.findIndex((x) => !x);
  const steps: StepItem[] = ['Choose a plan', 'Credit in wallet', 'Create a campaign', 'Campaign goes live'].map((label, i) => ({ label, state: items[i] ? 'done' : i === first ? 'now' : 'todo' }));
  return (
    <Card title="Get your first campaign live">
      <div className="col" style={{ gap: 18 }}>
        <div className="explain"><Clip name="brand-explainer" label="How it works: your campaign goes to verified creators and real views fill up" className="wide cl-side" />
        <div className="explain-steps"><Steps tone="brand" items={steps} /></div></div>
        {has
          ? <div><Link className="btn" href="/brand/campaigns/new"><Icon n="plus" />Create your first campaign</Link></div>
          : <div className="tip"><Icon n="flag" /><span>Start with a plan. Its price becomes wallet credit that you spend on campaigns. <Link href="/brand/plans" className="strong" style={{ color: 'var(--br)' }}>See plans</Link></span></div>}
      </div>
    </Card>
  );
}
