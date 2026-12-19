'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { payOrder } from '@/lib/checkout';
import { date, inr, rupeesToPaise } from '@/lib/format';
import { useAction, useApi, type Me } from '@/lib/hooks';
import { Async, Card, Field, Page, Pill } from '@/components/ui';

interface Plans { plans: { id: string; name: string; pricePaise: number; validityMonths: number; campaignLimit: number | null }[]; topupPacks: number[]; minTopupPaise: number }
interface Wallet { balancePaise: number; subscription: null | { plan: string; expiresAt: string; campaignsLeft: number | null } }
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
    <Page title="Plan and wallet" icon="wallet" tone="brand" sub="A plan gives you wallet credit equal to its price. Spend it on campaigns.">
      <Async state={wallet}>{(w) => (
        <div className="card hero row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div><span className="mut">Wallet credit</span><div style={{ fontSize: 34, fontWeight: 800 }}>{inr(w.balancePaise)}</div></div>
          <div className="right">{w.subscription ? <><b>{w.subscription.plan} plan</b><div className="mut">Valid until {date(w.subscription.expiresAt)}</div></> : <span className="mut">No active plan</span>}</div>
        </div>)}
      </Async>
      <Async state={plans}>{(p) => (
        <Async state={wallet}>{(w) => {
          const cur = w.subscription ? p.plans.find((x) => x.name === w.subscription!.plan) : null;
          return (
            <>
              <div className="grid g3">
                {p.plans.map((pl) => {
                  const isCur = cur?.id === pl.id; const lower = cur ? pl.pricePaise <= cur.pricePaise : false;
                  const diff = cur ? pl.pricePaise - cur.pricePaise : pl.pricePaise;
                  return (
                    <Card key={pl.id} className={isCur ? '' : ''}>
                      <div className="col" style={{ height: '100%' }}>
                        <div className="row"><h2 style={{ fontSize: 20 }}>{pl.name}</h2><div className="sp" />{isCur && <Pill s="active" />}</div>
                        <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-.02em' }}>{inr(pl.pricePaise)}</div>
                        <ul className="mut" style={{ paddingLeft: 18, margin: 0, display: 'grid', gap: 4 }}>
                          <li>{inr(pl.pricePaise)} of wallet credit</li>
                          <li>{pl.campaignLimit ? `${pl.campaignLimit} campaigns` : 'Unlimited campaigns'}</li>
                          <li>Valid for {pl.validityMonths} months</li>
                        </ul>
                        <div style={{ marginTop: 'auto' }}>
                          {isCur ? <button className="btn sec" disabled>Your plan</button>
                            : lower ? <button className="btn sec" disabled>Lower than your plan</button>
                            : <button className="btn" disabled={busy} onClick={() => pay(cur ? '/brand/plan/upgrade' : '/brand/plan/purchase', { planId: pl.id }, cur ? 'Plan upgraded' : 'Plan activated')}>{cur ? `Upgrade for ${inr(diff)}` : `Buy for ${inr(pl.pricePaise)}`}</button>}
                        </div>
                      </div>
                    </Card>);
                })}
              </div>
              <Card title="Top up your wallet">
                {!w.subscription ? <div className="note">Buy a plan first. Top-ups do not extend your plan&apos;s validity.</div> : (
                  <div className="col">
                    <div className="row wrap">{p.topupPacks.map((a) => <button key={a} className="btn sec" disabled={busy} onClick={() => pay('/brand/topup', { amountPaise: a }, `${inr(a)} added`)}>Add {inr(a)}</button>)}</div>
                    <div className="row" style={{ alignItems: 'flex-end' }}>
                      <Field label="Other amount in ₹" hint={`Minimum ${inr(p.minTopupPaise)}`}><input className="in" inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} /></Field>
                      <button className="btn" disabled={busy || !custom} onClick={() => pay('/brand/topup', { amountPaise: rupeesToPaise(custom) }, 'Wallet topped up')}>Add credit</button>
                    </div>
                  </div>)}
              </Card>
            </>);
        }}</Async>)}
      </Async>
    </Page>
  );
}
