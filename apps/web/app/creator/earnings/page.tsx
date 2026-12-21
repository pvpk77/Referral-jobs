'use client';
import { date, inr } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Async, Card, Empty, Page, Pill, Stat } from '@/components/ui';

interface Row { id: string; at: string; kind: string; title: string; amountPaise: number; note: string | null }
interface Statement { earnedPaise: number; paidPaise: number; rows: Row[] }
interface Earnings { availablePaise: number; pendingPaise: number; inPayoutPaise: number }

const KIND: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'neutral'; sign: '+' | '−' | '' }> = {
  reward: { label: 'Reward', tone: 'ok', sign: '+' },
  below_min: { label: 'Below minimum', tone: 'warn', sign: '' },
  claim_rejected: { label: 'Not approved', tone: 'bad', sign: '' },
  payout_requested: { label: 'Payout requested', tone: 'warn', sign: '−' },
  payout_paid: { label: 'Paid out', tone: 'ok', sign: '−' },
  payout_failed: { label: 'Payout failed', tone: 'bad', sign: '' },
  payout_rejected: { label: 'Payout declined', tone: 'bad', sign: '' },
};

export default function EarningsPage() {
  const st = useApi<Statement>('/creator/statement');
  const e = useApi<Earnings>('/creator/earnings');
  return (
    <Page title="Earnings" icon="receipt" tone="creator">
      <Async state={e} sk="stats">{(x) => (
        <div className="grid g4">
          <Stat label="Ready to withdraw" value={inr(x.availablePaise)} icon="wallet" tone="creator" />
          <Stat label="Being earned on tasks" value={inr(x.pendingPaise)} icon="tasks" />
          <Stat label="With the payments team" value={inr(x.inPayoutPaise)} icon="clock" />
          <Stat label="Paid to you" value={inr(st.data?.paidPaise ?? 0)} icon="check" />
        </div>)}
      </Async>
      <Card title="Statement" className="pad0">
        <Async state={st}>{(s) => s.rows.length === 0
          ? <Empty art="wallet-low" title="Nothing here yet" hint="Approved rewards and payouts will be listed here, newest first." />
          : <div className="tw"><table className="tbl"><thead><tr><th>Date</th><th>What</th><th>Details</th><th className="right">Amount</th></tr></thead>
            <tbody>{s.rows.map((r) => { const k = KIND[r.kind]!; return (
              <tr key={r.id}><td>{date(r.at)}</td><td><div className="strong">{r.title}</div><Pill s={k.label} tone={k.tone} /></td><td className="mut">{r.note ?? ''}</td>
                <td className="right strong">{r.amountPaise ? `${k.sign}${inr(r.amountPaise)}` : '—'}</td></tr>); })}</tbody></table></div>}
        </Async>
      </Card>
    </Page>
  );
}
