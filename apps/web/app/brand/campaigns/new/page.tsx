'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { inr, num, paiseToRupees, rupeesToPaise } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Card, Field, Page } from '@/components/ui';

interface Quote { minViews: number; minBudgetPaise: number; suggestedBudgetPaise: number }
interface Wallet { balancePaise: number; subscription: null | { campaignsLeft: number | null } }
const CATS = ['jobs', 'tech', 'fashion', 'food', 'travel', 'finance', 'education', 'gaming', 'lifestyle', 'business'];

export default function NewCampaign() {
  const router = useRouter();
  const wallet = useApi<Wallet>('/brand/wallet');
  const { run, busy } = useAction();
  const [f, setF] = useState({ title: '', targetUrl: '', category: 'jobs', description: '' });
  const [views, setViews] = useState('3000');
  const [budget, setBudget] = useState('');
  const [touched, setTouched] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);

  const v = parseInt(views, 10) || 0;
  useEffect(() => {
    if (v <= 0) return;
    const t = setTimeout(() => {
      api<Quote>(`/brand/budget-quote?views=${v}`).then((q) => { setQuote(q); if (!touched) setBudget(paiseToRupees(q.suggestedBudgetPaise)); }).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [v, touched]);

  const budgetPaise = budget ? rupeesToPaise(budget) : 0;
  const bal = wallet.data?.balancePaise ?? 0;
  const short = budgetPaise > bal;
  const low = quote ? budgetPaise < quote.minBudgetPaise : false;
  const noPlan = wallet.data && !wallet.data.subscription;

  return (
    <Page title="New campaign" icon="plus" tone="brand" sub="Tell us what to promote and what you are willing to spend. We review it and match it with a creator.">
      <div className="grid g21" style={{ alignItems: 'start' }}>
        <Card>
          <form className="col" style={{ gap: 18 }} onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => api('/brand/campaigns', { body: { ...f, description: f.description || undefined, viewsTarget: v, budgetPaise } }), 'Campaign sent for review')) router.replace('/brand');
          }}>
            <Field label="Campaign name"><input className="in" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Hiring: customer support" /></Field>
            <Field label="Link people should visit" hint="Your careers page, landing page or website."><input className="in" type="url" required value={f.targetUrl} onChange={(e) => setF({ ...f, targetUrl: e.target.value })} placeholder="https://" /></Field>
            <div className="grid g2">
              <Field label="Category"><select className="in" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field label="Views you want" hint={quote ? `At least ${num(quote.minViews)}` : undefined}><input className="in" type="number" min={1} required value={views} onChange={(e) => { setViews(e.target.value); setTouched(false); }} /></Field>
            </div>
            <Field label="Budget in ₹" hint={quote ? `Suggested ${inr(quote.suggestedBudgetPaise)} · minimum ${inr(quote.minBudgetPaise)}. Anything not delivered is returned to your wallet.` : undefined}>
              <input className="in" inputMode="decimal" required value={budget} onChange={(e) => { setBudget(e.target.value); setTouched(true); }} />
            </Field>
            {low && <div className="err">The budget is below the minimum for {num(v)} views.</div>}
            <Field label="Anything creators should know? (optional)"><textarea className="in" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <div className="row"><button className="btn" disabled={busy || short || low || !!noPlan || v <= 0}>{busy ? 'Sending…' : 'Send for review'}</button><Link className="btn sec" href="/brand">Cancel</Link></div>
          </form>
        </Card>
        <div className="col">
          <Card title="Summary">
            <div className="col" style={{ gap: 8 }}>
              <div className="row"><span className="mut">Views</span><div className="sp" /><b>{num(v)}</b></div>
              <div className="row"><span className="mut">Budget set aside</span><div className="sp" /><b>{inr(budgetPaise)}</b></div>
              <div className="row"><span className="mut">Wallet credit</span><div className="sp" /><b>{inr(bal)}</b></div>
              <div className="row"><span className="mut">Left after</span><div className="sp" /><b style={{ color: short ? 'var(--bad)' : undefined }}>{inr(bal - budgetPaise)}</b></div>
            </div>
          </Card>
          {short && <div className="note bad">Your wallet is {inr(budgetPaise - bal)} short. <Link href="/brand/plans" className="strong">Top up</Link></div>}
          {noPlan && <div className="note">You need an active plan first. <Link href="/brand/plans" className="strong">Choose a plan</Link></div>}
          <div className="note info">The budget is set aside when you send the campaign. If we reject it, the full amount goes back to your wallet.</div>
        </div>
      </div>
    </Page>
  );
}
