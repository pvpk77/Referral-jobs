'use client';
import Link from 'next/link';
import { inr } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Async, CountUp, Empty, Icon, Page } from '@/components/ui';
import { istDate } from '@/components/live';

interface Row { id: string; at: string; kind: string; title: string; amountPaise: number; note: string | null }
interface Statement { earnedPaise: number; paidPaise: number; rows: Row[] }
interface Earnings { availablePaise: number; pendingPaise: number; inPayoutPaise: number; paidPaise: number }

const KIND: Record<string, { label: string; tone: 'in' | 'out' | 'warn' | 'bad'; sign: '+' | '−' | ''; icon: string }> = {
  reward: { label: 'Reward', tone: 'in', sign: '+', icon: 'star' },
  below_min: { label: 'Below minimum', tone: 'warn', sign: '', icon: 'flag' },
  claim_rejected: { label: 'Not approved', tone: 'bad', sign: '', icon: 'x' },
  payout_requested: { label: 'Payout requested', tone: 'warn', sign: '−', icon: 'clock' },
  payout_paid: { label: 'Paid to your bank', tone: 'out', sign: '−', icon: 'bank' },
  payout_failed: { label: 'Payout failed', tone: 'bad', sign: '', icon: 'x' },
  payout_rejected: { label: 'Payout declined', tone: 'bad', sign: '', icon: 'x' },
};
const monthKey = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 7);

export default function EarningsPage() {
  const st = useApi<Statement>('/creator/statement');
  const e = useApi<Earnings>('/creator/earnings');
  return (
    <Page title="Earnings" icon="receipt" tone="creator">
      <div className="dxp t-cr" style={{ gap: 18 }}>
        <Async state={e} sk="stats">{(x) => <Flow x={x} />}</Async>
        <Async state={st} sk="list">{(s) => s.rows.length === 0
          ? <div className="dx-card"><Empty art="wallet-low" title="Nothing here yet" hint="Approved rewards and payouts are listed here, newest first." action={<Link className="btn" href="/creator">See your tasks</Link>} /></div>
          : <><Months rows={s.rows} /><Ledger rows={s.rows} /></>}
        </Async>
      </div>
    </Page>
  );
}

/** Where the money is on its way to the creator's bank, left to right. */
function Flow({ x }: { x: Earnings }) {
  const steps = [
    { k: 'Being earned', v: x.pendingPaise, note: 'on tasks still running', icon: 'tasks' },
    { k: 'Ready to withdraw', v: x.availablePaise, note: 'in your wallet', icon: 'wallet', hi: true },
    { k: 'Being paid', v: x.inPayoutPaise, note: 'with the payments team', icon: 'clock' },
    { k: 'Paid to you', v: x.paidPaise, note: 'in your bank', icon: 'bank' },
  ];
  return (
    <section className="ef" aria-label="Your money, step by step">
      {steps.map((s, i) => (
        <div key={s.k} className={`ef-s${s.hi ? ' hi' : ''}`}>
          <span className="ef-ic"><Icon n={s.icon} /></span>
          <small>{s.k}</small>
          <b><CountUp value={s.v} format={inr} step={100} /></b>
          <span className="ef-n">{s.note}</span>
          {i < steps.length - 1 && <i className="ef-arrow" aria-hidden="true"><Icon n="chev" /></i>}
        </div>))}
      {x.availablePaise > 0 && <Link className="btn ef-go" href="/creator/payouts">Withdraw</Link>}
    </section>
  );
}

/** Approved rewards per month, the last six months. */
function Months({ rows }: { rows: Row[] }) {
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 15); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const sum = new Map<string, number>();
  for (const r of rows) if (r.kind === 'reward') sum.set(monthKey(r.at), (sum.get(monthKey(r.at)) ?? 0) + r.amountPaise);
  const vals = months.map((m) => sum.get(m) ?? 0);
  const max = Math.max(1, ...vals);
  const total = vals.reduce((a, b) => a + b, 0);
  const best = vals.indexOf(Math.max(...vals));
  return (
    <section className="dx-card em">
      <div className="em-h"><div><small>Earned in the last 6 months</small><b>{inr(total)}</b></div>{vals[5] ? <span className="dx-chg up">{inr(vals[5])} this month</span> : null}</div>
      <div className="em-bars" role="img" aria-label={`Monthly earnings: ${months.map((m, i) => `${m} ${inr(vals[i])}`).join(', ')}`}>
        {months.map((m, i) => (
          <div key={m} className={`em-b${i === 5 ? ' now' : ''}${i === best && vals[i] ? ' best' : ''}`}>
            <span className="em-v">{vals[i] ? inr(vals[i]) : ''}</span>
            <i style={{ height: `${Math.max(3, (vals[i]! / max) * 100)}%` }} />
            <small>{istDate(`${m}-15T12:00:00+05:30`, { month: 'short' })}</small>
          </div>))}
      </div>
    </section>
  );
}

/** Every rupee in and out, grouped by month. */
function Ledger({ rows }: { rows: Row[] }) {
  const groups: [string, Row[]][] = [];
  for (const r of rows) { const k = monthKey(r.at); const g = groups[groups.length - 1]; if (g && g[0] === k) g[1].push(r); else groups.push([k, [r]]); }
  return (
    <section className="dx-card el">
      <h3>Statement</h3>
      {groups.map(([m, rs]) => (
        <div key={m} className="el-g">
          <div className="el-m">{istDate(`${m}-15T12:00:00+05:30`, { month: 'long', year: 'numeric' })}</div>
          {rs.map((r) => { const k = KIND[r.kind] ?? { label: r.kind, tone: 'warn' as const, sign: '' as const, icon: 'list' }; return (
            <div key={r.id} className={`el-r t-${k.tone}`}>
              <span className="el-ic"><Icon n={k.icon} /></span>
              <span className="el-t"><b>{r.title}</b><small>{k.label}{r.note ? `. ${r.note}` : ''}</small></span>
              <span className="el-a"><b>{r.amountPaise ? `${k.sign}${inr(r.amountPaise)}` : '₹0'}</b><small>{istDate(r.at, { day: 'numeric', month: 'short' })}</small></span>
            </div>); })}
        </div>))}
    </section>
  );
}
