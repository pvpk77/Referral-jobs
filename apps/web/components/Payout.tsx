'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date, inr, paiseToRupees, payoutWindow, rupeesToPaise } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Empty, Field, Icon, Page, Pill, Steps } from './ui';

interface Masked { method: 'upi'; upiId: string } 
interface MaskedBank { method: 'bank'; accountName: string; accountNumber: string; ifsc: string; bankName?: string }
interface Redemptions { windowOpen: boolean; requests: { id: string; amountPaise: number; status: string; requestedAt: string; paidAt: string | null; reference: string | null; reason: string | null }[] }

/** Payout details and money-out requests. Creators withdraw earnings; brands take back unused credit. */
export function PayoutPage({ role, available }: { role: 'creator' | 'brand'; available: number }) {
  const details = useApi<Masked | MaskedBank | null>('/me/payout-details');
  const reds = useApi<Redemptions>('/me/redemptions');
  const { run, busy } = useAction();
  const [method, setMethod] = useState<'upi' | 'bank'>('upi');
  const [f, setF] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState('');
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const [pan, setPan] = useState('');
  const win = payoutWindow();
  const d = details.data;

  return (
    <Page title={role === 'creator' ? 'Payouts' : 'Refunds'} icon={role === 'creator' ? 'wallet' : 'refund'} tone={role === 'creator' ? 'creator' : 'brand'} sub={role === 'creator' ? 'Withdraw your approved earnings. Payments are made on the 25th.' : 'Take unused wallet credit back to your bank account.'}>
      <Card>
        <div className="col" style={{ gap: 16 }}>
          <div className="row wrap" style={{ gap: 10 }}>
            <span className={`pill ${win.open ? 'ok' : 'warn'}`}><Icon n="clock" />{win.open ? 'Requests are open today' : `Requests open ${date(win.on)} (in ${win.days} ${win.days === 1 ? 'day' : 'days'})`}</span>
            <small className="mut">Money moves only on the 24th and 25th of each month.</small>
          </div>
          <Steps tone={role} items={[
            { label: 'Save your details', note: details.data ? 'Done' : 'UPI or bank', state: details.data ? 'done' : 'now' },
            { label: 'Request on the 24th or 25th', note: win.open ? 'Open now' : 'Wait for the window', state: !details.data ? 'todo' : win.open ? 'now' : 'todo' },
            { label: 'We check and pay', note: 'On the 25th', state: 'todo' },
            { label: 'Money in your account', note: 'Status shows below', state: 'todo' },
          ]} />
        </div>
      </Card>
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <Card title="Where we pay you">
          <>{details.loading && !details.data ? <div className="mut">Loading…</div> : (
            <div className="col">
              {d ? <div className="saved"><span className="ic2"><Icon n="check" /></span><div><b>{d.method === 'upi' ? 'UPI' : 'Bank account'} saved</b><div className="mut">{d.method === 'upi' ? d.upiId : `${d.accountName}, ${d.accountNumber}, ${d.ifsc}`}</div><small className="mut">Saving again below replaces it.</small></div></div> : <div className="note warn">Add your details first. We cannot pay you without them.</div>}
              <div className="seg"><button className={method === 'upi' ? 'on' : ''} onClick={() => setMethod('upi')}>UPI</button><button className={method === 'bank' ? 'on' : ''} onClick={() => setMethod('bank')}>Bank account</button></div>
              {method === 'upi' ? (
                <Field label="UPI ID"><input className="in" placeholder="name@bank" value={f.upiId ?? ''} onChange={set('upiId')} /></Field>
              ) : (
                <>
                  <Field label="Account holder name"><input className="in" value={f.accountName ?? ''} onChange={set('accountName')} /></Field>
                  <div className="grid g2"><Field label="Account number"><input className="in" inputMode="numeric" value={f.accountNumber ?? ''} onChange={set('accountNumber')} /></Field>
                    <Field label="IFSC"><input className="in" value={f.ifsc ?? ''} onChange={set('ifsc')} /></Field></div>
                </>
              )}
              <button className="btn" disabled={busy} onClick={async () => {
                const body = method === 'upi' ? { method, upiId: f.upiId ?? '' } : { method, accountName: f.accountName ?? '', accountNumber: f.accountNumber ?? '', ifsc: f.ifsc ?? '' };
                if (await run(() => api('/me/payout-details', { method: 'PUT', body }), 'Details saved')) details.reload();
              }}>Save details</button>
              <small className="mut">Your details are encrypted. Only the payments team can see them when paying you.</small>
              {role === 'creator' && (
                <div className="row" style={{ alignItems: 'flex-end' }}>
                  <Field label="PAN (for tax records)"><input className="in" value={pan} onChange={(e) => setPan(e.target.value)} placeholder="ABCDE1234F" /></Field>
                  <button className="btn sec" disabled={busy || !pan} onClick={async () => { if (await run(() => api('/creator/pan', { method: 'PUT', body: { pan } }), 'PAN saved')) setPan(''); }}>Save PAN</button>
                </div>)}
            </div>)}</>
        </Card>
        <Card title={role === 'creator' ? 'Request a payout' : 'Request a refund'}>
          <Async state={reds}>{(r) => (
            <div className="col">
              <div className="stat"><small>Available now</small><b>{inr(available)}</b></div>
              {r.windowOpen
                ? <div className="note info">Requests are open today. Admin reviews them and pays on the 25th.</div>
                : <div className="note">Requests open on the 24th and 25th of each month. Your balance stays safe until then.</div>}
              <Field label="Amount in ₹"><input className="in" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={paiseToRupees(available)} /></Field>
              <div className="row"><button className="btn" disabled={busy || !r.windowOpen || !amount} onClick={async () => { if (await run(() => api('/me/redemptions', { body: { amountPaise: rupeesToPaise(amount) } }), 'Request sent')) { setAmount(''); reds.reload(); } }}>Send request</button>
                <button className="btn sec" disabled={!r.windowOpen} onClick={() => setAmount(paiseToRupees(available))}>Use full balance</button></div>
              {r.windowOpen && available > 0 && <div className="quick" aria-label="Quick amounts">{[25, 50, 75].map((q) => <button key={q} type="button" onClick={() => setAmount(paiseToRupees(Math.floor(available * q / 100)))}>{q}%</button>)}</div>}
            </div>)}
          </Async>
        </Card>
      </div>
      <Card title="Payment history" className="pad0">
        <Async state={reds}>{(r) => r.requests.length === 0 ? <Empty title="No payout requests yet" hint="Requests you make will be listed here with their status." /> : (
          <div className="tw"><table className="tbl"><thead><tr><th>Requested</th><th>Amount</th><th>Status</th><th>Reference</th></tr></thead>
            <tbody>{r.requests.map((x) => <tr key={x.id}><td>{date(x.requestedAt)}</td><td className="strong">{inr(x.amountPaise)}</td><td><Pill s={x.status} /></td><td>{x.reference ?? x.reason ?? '—'}</td></tr>)}</tbody></table></div>)}
        </Async>
      </Card>
    </Page>
  );
}
