'use client';
import { useState, type CSSProperties } from 'react';
import { api } from '@/lib/api';
import { payOrder } from '@/lib/checkout';
import { date, inr, rupeesToPaise } from '@/lib/format';
import { useAction, useApi, type Me } from '@/lib/hooks';
import { Async, Card, Field, Ico3, Icon, Page } from '@/components/ui';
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
      <div className="dxp">
      <Async state={wallet} sk="block">{(w) => {
        const sub = w.subscription; const held = w.heldPaise ?? 0;
        const used = sub?.campaignLimit ? Math.min(100, Math.round((sub.campaignsUsed / sub.campaignLimit) * 100)) : 0;
        const days = sub ? Math.ceil((new Date(sub.expiresAt).getTime() - Date.now()) / 86400_000) : 0;
        return (
          <section className="dx-pulse pw-hero" aria-label="Wallet">
            <div className="po-top">
              <div><span className="dp-l">Free to spend on campaigns</span><div className="dp-big">{inr(w.balancePaise)}</div>
                <span className="dp-s">{held > 0 ? <>{inr(held)} more is reserved for running campaigns</> : 'Nothing reserved right now'}</span></div>
              {sub && <div className="po-gauge ok pw-ring" style={{ '--p': used, background: `radial-gradient(closest-side,#0B3529 76%,transparent 77% 100%),conic-gradient(#FFC65C ${used}%,rgba(255,255,255,.12) 0)` } as CSSProperties}>
                <span>{sub.campaignLimit === null ? '∞' : sub.campaignsLeft}</span><small>{sub.campaignLimit === null ? 'campaigns' : 'campaigns left'}</small></div>}
            </div>
            <div className="dp-wallet">
              <div><small>Plan</small><b>{sub ? sub.plan : 'None yet'}</b></div>
              <div><small>Valid until</small><b>{sub ? date(sub.expiresAt) : '—'}</b></div>
              <div><small>{sub ? 'Days left' : 'Campaigns used'}</small><b>{sub ? Math.max(0, days) : 0}</b></div>
              <a href="#topup" className="dp-go">Add credit<Icon n="chev" /></a>
            </div>
          </section>);
      }}</Async>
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
              <div className="sec-n" style={{ marginTop: 8 }} id="topup"><span className="n">2</span><h2>Add credit when you need more</h2></div>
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
              <div className="dx-h" id="history"><h2>Wallet history</h2></div>
              {w.transactions.length === 0 ? <div className="dx-card dx-quiet"><Icon n="wallet" /><span>Plan purchases, top-ups and campaign budgets appear here.</span></div> : (
                <div className="dx-rows">{w.transactions.map((t) => { const inn = t.amountPaise >= 0; return (
                  <div key={t.id} className={`dx-row${inn ? ' paid' : ''}`}>
                    <span className={`dr-ic${inn ? ' ok' : ''}`}><Icon n={inn ? 'plus' : t.kind === 'campaign_hold' ? 'megaphone' : 'arrow'} /></span>
                    <span className="dr-t"><b>{KIND[t.kind] ?? t.kind}</b><small>{dateTime(t.at)}</small></span>
                    <span className="dr-r"><b>{inn ? '+' : '−'}{inr(Math.abs(t.amountPaise))}</b></span>
                  </div>); })}</div>)}
            </>);
        }}</Async>)}
      </Async>
      </div>
    </Page>
  );
}
