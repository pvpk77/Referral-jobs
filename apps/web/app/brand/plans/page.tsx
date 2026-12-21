'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { payOrder } from '@/lib/checkout';
import { date, inr, rupeesToPaise } from '@/lib/format';
import { useAction, useApi, type Me } from '@/lib/hooks';
import { Async, Card, Empty, Field, Ico3, Icon, Page, Progress } from '@/components/ui';
import { dateTime } from '@/lib/format';

interface Plans { plans: { id: string; name: string; pricePaise: number; validityMonths: number; campaignLimit: number | null }[]; topupPacks: number[]; minTopupPaise: number }
interface Wallet { balancePaise: number; heldPaise?: number; subscription: null | { plan: string; expiresAt: string; campaignsLeft: number | null; campaignsUsed: number; campaignLimit: number | null }; transactions: { id: string; kind: string; at: string; amountPaise: number }[] }
const KIND: Record<string, string> = { plan_purchase: 'Plan purchase', topup: 'Top-up', campaign_hold: 'Reserved for a campaign', hold_release: 'Reservation released', reward_credit: 'Campaign settled', redemption_hold: 'Refund requested', payout: 'Refund paid' };
interface Order { gatewayOrderId: string; amountPaise: number }

export default function PlansPage() {
  const plans = useApi<Plans>('/plans');
  const wallet = useApi<Wallet>('/brand/wallet');
  const me = useApi<{ user: Me }>('/auth/me');
  const { run, busy } = useAction();
  const [custom, setCustom] = useState('');

  const pay = async (start: string, body: unknown, done: string) => {
    const ok = await run(async () => {
      const order = await api<Order>(start, { body });
      await payOrder(order, { name: me.data?.user.displayName ?? '', email: me.data?.user.email ?? '' });
    }, done);
    if (ok) wallet.reload();
  };

  return (
    <Page title="Plan and wallet" icon="wallet" tone="brand">
      <Async state={wallet} sk="block">{(w) => (
        <section className="card hero t-brand" aria-label="Wallet">
          <div className="hero-top">
            <div><span className="lbl">Wallet</span><div className="big">{inr(w.balancePaise + (w.heldPaise ?? 0))}</div>{(w.heldPaise ?? 0) > 0 && <div className="lbl" style={{ marginTop: 4 }}>{inr(w.heldPaise ?? 0)} reserved for running campaigns, {inr(w.balancePaise)} free</div>}</div>
            <div style={{ textAlign: 'right' }}>{w.subscription ? <><span className="chipnote"><Icon n="check" />{w.subscription.plan} plan</span><div className="lbl" style={{ marginTop: 6 }}>Valid until {date(w.subscription.expiresAt)}</div></> : <span className="chipnote">No active plan</span>}</div>
          </div>
          {w.subscription && w.subscription.campaignLimit !== null && (
            <div style={{ marginTop: 18 }}><Progress pct={(w.subscription.campaignsUsed / w.subscription.campaignLimit) * 100} /><small className="lbl">{w.subscription.campaignsUsed} of {w.subscription.campaignLimit} campaigns used</small></div>)}
          <div>
          </div>
        </section>)}
      </Async>
      <Async state={plans} sk="cards">{(p) => (
        <Async state={wallet}>{(w) => {
          const cur = w.subscription ? p.plans.find((x) => x.name === w.subscription!.plan) : null;
          const sorted = [...p.plans].sort((a, b) => a.pricePaise - b.pricePaise);
          const rec = sorted.length > 1 ? sorted[1].id : sorted[0]?.id;
          return (
            <>
              <div className="sec-n"><span className="n">1</span><h2>{cur ? 'Your plan, and upgrades' : 'Choose a plan'}</h2></div>
              <div className="grid g3" style={{ marginTop: -4 }}>
                {sorted.map((pl, i) => {
                  const isCur = cur?.id === pl.id; const lower = cur ? pl.pricePaise <= cur.pricePaise && !isCur : false;
                  const diff = cur ? pl.pricePaise - cur.pricePaise : pl.pricePaise;
                  return (
                    <article key={pl.id} className={`card plan${isCur ? ' cur' : ''}`}>
                      {isCur ? <span className="ribbon">Your plan</span> : !cur && pl.id === rec ? <span className="ribbon">Most popular</span> : null}
                      <Ico3 n={(['plane', 'chart', 'trophy'] as const)[i] ?? 'gift'} size={56} />
                      <h2 style={{ fontSize: 20 }}>{pl.name}</h2>
                      <div><div className="price">{inr(pl.pricePaise)}</div><small className="mut">one time, becomes wallet credit</small></div>
                      <ul className="feat">
                        <li><Icon n="check" /><span><b>{inr(pl.pricePaise)}</b> of wallet credit</span></li>
                        <li><Icon n="check" /><span><b>{pl.campaignLimit ?? 'Unlimited'}</b> {pl.campaignLimit === 1 ? 'campaign' : 'campaigns'}</span></li>
                        <li><Icon n="check" /><span>Valid for <b>{pl.validityMonths} months</b></span></li>
                      </ul>
                      <div style={{ marginTop: 'auto' }}>
                        {isCur ? <button className="btn sec" style={{ width: '100%' }} disabled>You are on this plan</button>
                          : lower ? <button className="btn sec" style={{ width: '100%' }} disabled>Lower than your plan</button>
                          : <button className="btn" style={{ width: '100%' }} disabled={busy} onClick={() => pay(cur ? '/brand/plan/upgrade' : '/brand/plan/purchase', { planId: pl.id }, cur ? 'Plan upgraded' : 'Plan activated')}>{cur ? `Upgrade, pay ${inr(diff)} more` : `Buy for ${inr(pl.pricePaise)}`}</button>}
                      </div>
                    </article>);
                })}
              </div>
              <div className="sec-n" style={{ marginTop: 8 }}><span className="n">2</span><h2>Add credit when you need more</h2></div>
              <Card>
                {!w.subscription ? <div className="note">Buy a plan first. Top-ups do not extend your plan&apos;s validity.</div> : (
                  <div className="col">
                    <div className="packs">{p.topupPacks.map((a) => <button key={a} className="pack" disabled={busy} onClick={() => pay('/brand/topup', { amountPaise: a }, `${inr(a)} added`)}><b>{inr(a)}</b><small>Add credit</small></button>)}</div>
                    <div className="row" style={{ alignItems: 'flex-end' }}>
                      <Field label="Or enter another amount in ₹" hint={`Minimum ${inr(p.minTopupPaise)}. Top-ups do not extend your plan's validity.`}><input className="in" inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} /></Field>
                      <button className="btn" disabled={busy || !custom} onClick={() => pay('/brand/topup', { amountPaise: rupeesToPaise(custom) }, 'Wallet topped up')}>Add credit</button>
                    </div>
                  </div>)}
              </Card>
              <Card title="Wallet history" className="pad0"><div id="history" />
                {w.transactions.length === 0 ? <Empty art="wallet-low" title="Nothing yet" hint="Plan purchases, top-ups and campaign budgets appear here." /> : (
                  <div className="tw"><table className="tbl"><thead><tr><th>Date</th><th>What</th><th className="right">Amount</th></tr></thead>
                    <tbody>{w.transactions.map((t) => { const inn = t.amountPaise >= 0; return <tr key={t.id}><td>{dateTime(t.at)}</td><td className="strong">{KIND[t.kind] ?? t.kind}</td><td className="right strong" style={{ color: inn ? 'var(--pri)' : undefined }}>{inn ? '+' : '−'}{inr(Math.abs(t.amountPaise))}</td></tr>; })}</tbody></table></div>)}
              </Card>
            </>);
        }}</Async>)}
      </Async>
    </Page>
  );
}
