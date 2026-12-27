'use client';
import { Fragment, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { Clip } from '@/components/Clip';
import { api } from '@/lib/api';
import { payOrder } from '@/lib/checkout';
import { date, inr, rupeesToPaise } from '@/lib/format';
import { useAction, useApi, type Me } from '@/lib/hooks';
import { Async, Card, Field, Ico3, Icon, Modal, Page } from '@/components/ui';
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
  const [paid, setPaid] = useState<{ amount: number; what: string } | null>(null);

  const pay = async (start: string, body: unknown, done: string) => {
    let amount = 0;
    const ok = await run(async () => {
      const order = await api<Order>(start, { body });
      amount = order.amountPaise;
      await payOrder(order, { name: me.data?.user.displayName ?? '', email: me.data?.user.email ?? '' });
    }, done);
    if (ok) { wallet.reload(); setPaid({ amount, what: done }); }
  };

  return (
    <Page title="Plan and wallet" icon="wallet" tone="brand">
      <div className="dxp">
      {paid && <PaidModal amount={paid.amount} what={paid.what} balance={wallet.data?.balancePaise ?? null} onClose={() => setPaid(null)} />}
      <Async state={wallet} sk="block">{(w) => {
        const sub = w.subscription; const held = w.heldPaise ?? 0;
        const used = sub?.campaignLimit ? Math.min(100, Math.round((sub.campaignsUsed / sub.campaignLimit) * 100)) : 0;
        const days = sub ? Math.ceil((new Date(sub.expiresAt).getTime() - Date.now()) / 86400_000) : 0;
        return (
          <section className="dx-pulse isl pw-hero" aria-label="Wallet">
            <div className="po-top">
              <div><span className="dp-l">Free to spend on campaigns</span><div className="dp-big">{inr(w.balancePaise)}</div>
                <span className="dp-s">{held > 0 ? <>{inr(held)} more is reserved for running campaigns</> : 'Nothing reserved right now'}</span></div>
              {sub && <div className="po-gauge isl ok pw-ring" style={{ '--p': used, background: `radial-gradient(closest-side,var(--em-1,#0B3529) 76%,transparent 77% 100%),conic-gradient(#FFC65C ${used}%,rgba(255,255,255,.12) 0)` } as CSSProperties}>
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
                      <Ico3 n={(['plan-starter', 'plan-growth', 'plan-business'] as const)[Math.min(i, 2)]!} fb={(['plane', 'chart', 'trophy'] as const)[Math.min(i, 2)]!} size={64} />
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
              {sorted.length > 1 && <details className="dx-card pw-cmp"><summary>Compare plans side by side</summary>
                <div className="pw-cmp-t" style={{ ['--n' as string]: sorted.length }}>
                  <div className="pw-r pw-hd"><span />{sorted.map((pl) => <b key={pl.id} className={cur?.id === pl.id ? 'cur' : ''}>{pl.name}</b>)}</div>
                  {([
                    ['Price, paid once', (pl: typeof sorted[number]) => inr(pl.pricePaise)],
                    ['Wallet credit you get', (pl: typeof sorted[number]) => inr(pl.pricePaise)],
                    ['Campaigns included', (pl: typeof sorted[number]) => (pl.campaignLimit === null ? 'Unlimited' : String(pl.campaignLimit))],
                    ['Valid for', (pl: typeof sorted[number]) => `${pl.validityMonths} months`],
                    ['Credit per campaign', (pl: typeof sorted[number]) => (pl.campaignLimit ? inr(Math.round(pl.pricePaise / pl.campaignLimit)) : 'No limit')],
                  ] as const).map(([k, f]) => <div key={k} className="pw-r"><span>{k}</span>{sorted.map((pl) => <b key={pl.id} className={cur?.id === pl.id ? 'cur' : ''}>{f(pl)}</b>)}</div>)}
                </div>
                <small className="mut">Unused credit stays in your wallet. You can take it back from Refunds on the payout days.</small>
              </details>}
              <div className="sec-n" style={{ marginTop: 8 }} id="topup"><span className="n">2</span><h2>Add credit when you need more</h2></div>
              <Card>
                {!w.subscription ? <div className="note">Buy a plan first. Top-ups do not extend your plan&apos;s validity.</div> : (
                  <div className="col">
                    <div className="packs">{p.topupPacks.map((a) => <button key={a} className="pack" disabled={busy} onClick={() => pay('/brand/topup', { amountPaise: a }, `${inr(a)} added`)}><b>{inr(a)}</b><small>Add credit</small></button>)}</div>
                    <div className="row pw-custom" style={{ alignItems: 'flex-end' }}>
                      <Field label="Or enter another amount in ₹" hint={`Minimum ${inr(p.minTopupPaise)}. Top-ups do not extend your plan's validity.`}><input className="in" inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} /></Field>
                      <button className="btn" disabled={busy || !custom} onClick={() => pay('/brand/topup', { amountPaise: rupeesToPaise(custom) }, 'Wallet topped up')}>Add credit</button>
                    </div>
                  </div>)}
              </Card>
              <div className="dx-h" id="history"><h2>Wallet history</h2></div>
              {w.transactions.length === 0 ? <div className="dx-card dx-quiet"><Icon n="wallet" /><span>Plan purchases, top-ups and campaign budgets appear here.</span></div> : (
                <div className="dx-rows pw-hist">{w.transactions.map((t, k) => { const inn = t.amountPaise >= 0; const mk = istMonth(t.at); const head = k === 0 || istMonth(w.transactions[k - 1]!.at) !== mk; return (<Fragment key={t.id}>{head && <div className="pw-m">{mk}</div>}
                  <div key={t.id} className={`dx-row${inn ? ' paid' : ''}`}>
                    <span className={`dr-ic${inn ? ' ok' : ''}`}><Icon n={inn ? 'plus' : t.kind === 'campaign_hold' ? 'megaphone' : 'arrow'} /></span>
                    <span className="dr-t"><b>{KIND[t.kind] ?? t.kind}</b><small>{dateTime(t.at)}</small></span>
                    <span className="dr-r"><b>{inn ? '+' : '−'}{inr(Math.abs(t.amountPaise))}</b></span>
                  </div></Fragment>); })}</div>)}
            </>);
        }}</Async>)}
      </Async>
      </div>
    </Page>
  );
}

const istMonth = (d: string) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'long', year: 'numeric' });

/** Shown once a plan or top-up payment goes through. */
function PaidModal({ amount, what, balance, onClose }: { amount: number; what: string; balance: number | null; onClose: () => void }) {
  return (
    <Modal title={what} onClose={onClose}>
      <div className="pw-paid">
        <Clip name="pay-success-loop" loop label="Gold coins drop into a green wallet" className="pw-clip" />
        <b>{amount ? `${inr(amount)} added to your wallet` : 'Payment received'}</b>
        <span>{balance !== null ? `You now have ${inr(balance)} free to spend on campaigns.` : 'Your wallet is updated.'} Your receipt is in Receipts.</span>
        <div className="row" style={{ gap: 8, justifyContent: 'center' }}><Link className="btn" href="/brand/campaigns/new">Create a campaign</Link><button className="btn sec" onClick={onClose}>Done</button></div>
      </div>
    </Modal>
  );
}
