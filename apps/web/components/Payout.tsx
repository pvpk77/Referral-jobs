'use client';
import { useEffect, useState } from 'react';
import { Clip } from './Clip';
import { api } from '@/lib/api';
import { date, inr, paiseToRupees, payoutWindow, rupeesToPaise } from '@/lib/format';
import { useAction, useApi, usePayoutDays } from '@/lib/hooks';
import { Async, Card, Empty, Field, Icon, Modal, Page, Pill, Progress } from './ui';

interface Masked { method: 'upi'; upiId: string }
interface MaskedBank { method: 'bank'; accountName: string; accountNumber: string; ifsc: string; bankName?: string }
interface Req { id: string; amountPaise: number; status: string; requestedAt: string; paidAt: string | null; reference: string | null; reason: string | null }
interface Redemptions { windowOpen: boolean; minPaise: number; requests: Req[] }

/** What happened to a request, in words a person can act on. */
function outcome(x: Req): { text: string; tone: 'bad' | 'mut' } | null {
  if (x.status === 'paid') return { text: x.reference ? `Reference ${x.reference}` : 'Paid', tone: 'mut' };
  if (x.status === 'failed') return { text: `The transfer failed and the money is back in your balance.${x.reason ? ` ${x.reason}` : ''} Check your payout details, then request again.`, tone: 'bad' };
  if (x.status === 'rejected') return { text: `Not approved, and the money is back in your balance.${x.reason ? ` Reason: ${x.reason}` : ''}`, tone: 'bad' };
  if (x.status === 'approved') return { text: 'Approved. You will be paid on the 25th.', tone: 'mut' };
  return { text: 'Waiting for a decision.', tone: 'mut' };
}

/** Payout details and money-out requests. Creators withdraw earnings; brands take back unused credit. */
export function PayoutPage({ role, available }: { role: 'creator' | 'brand'; available: number }) {
  const details = useApi<Masked | MaskedBank | null>('/me/payout-details');
  const reds = useApi<Redemptions>('/me/redemptions');
  const prof = useApi<{ hasPan?: boolean }>(role === 'creator' ? '/me/profile' : null);
  const { run, busy } = useAction();
  const [method, setMethod] = useState<'upi' | 'bank'>('upi');
  const [f, setF] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [pan, setPan] = useState('');
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const pd = usePayoutDays();
  const win = payoutWindow(new Date(), pd.startDay, pd.endDay);
  const d = details.data;
  const filled = method === 'upi' ? !!f.upiId?.trim() : !!(f.accountName?.trim() && f.accountNumber?.trim() && f.ifsc?.trim());
  const where = d ? (d.method === 'upi' ? d.upiId : `${d.accountName}, ${d.accountNumber}`) : '';

  return (
    <Page title={role === 'creator' ? 'Payouts' : 'Refunds'} icon={role === 'creator' ? 'wallet' : 'refund'} tone={role === 'creator' ? 'creator' : 'brand'}>
      {role === 'creator' && reds.data && <Celebrate reqs={reds.data.requests} />}
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <Card title={role === 'creator' ? 'Request a payout' : 'Request a refund'}>
          <Async state={reds} sk="block">{(r) => {
            const short = Math.max(0, r.minPaise - available);
            const amt = amount ? rupeesToPaise(amount) : 0;
            const bad = amt > 0 && (amt < r.minPaise || amt > available);
            return (
              <div className="col">
                <div className="stat"><small>Available now</small><b>{inr(available)}</b></div>
                <div>
                  <Progress pct={Math.min(100, Math.floor((available * 100) / r.minPaise))} />
                  <small className="mut">{short > 0 ? `${inr(r.minPaise)} minimum. You are ${inr(short)} away.` : `${inr(r.minPaise)} minimum. You are above it.`}</small>
                </div>
                <span className={`pill ${r.windowOpen ? 'ok' : 'warn'}`} style={{ alignSelf: 'flex-start' }}><Icon n="clock" />{r.windowOpen ? 'Requests are open today' : `Requests open ${date(win.on)}, in ${win.days} ${win.days === 1 ? 'day' : 'days'}`}</span>
                <Field label="Amount in ₹" hint={bad ? (amt < r.minPaise ? `At least ${inr(r.minPaise)}.` : `More than your balance of ${inr(available)}.`) : undefined}>
                  <input className="in" inputMode="decimal" value={amount} disabled={!r.windowOpen} onChange={(e) => setAmount(e.target.value)} placeholder={paiseToRupees(available)} />
                </Field>
                <div className="row wrap" style={{ gap: 8 }}>
                  <button className="btn" disabled={busy || !r.windowOpen || !amount || bad || !d} onClick={() => setConfirm(true)}>Review request</button>
                  <button className="btn sec" disabled={!r.windowOpen || available <= 0} onClick={() => setAmount(paiseToRupees(available))}>Use full balance</button>
                </div>
                {!d && <small className="mut">Save where we pay you first.</small>}
                {confirm && (
                  <Modal title="Send this request?" onClose={() => setConfirm(false)}>
                    <div className="col">
                      <div className="stat"><small>You will receive</small><b>{inr(amt)}</b></div>
                      <div className="saved"><span className="ic2"><Icon n="bank" /></span><div><b>{d?.method === 'upi' ? 'UPI' : 'Bank account'}</b><div className="mut">{where}</div></div></div>
                      <small className="mut">Our team checks it and pays on the 25th. Declined or failed payouts return to your balance.</small>
                      <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setConfirm(false)}>Cancel</button>
                        <button className="btn" disabled={busy} onClick={async () => { if (await run(() => api('/me/redemptions', { body: { amountPaise: amt } }), 'Request sent')) { setConfirm(false); setAmount(''); reds.reload(); } }}>Send request</button></div>
                    </div>
                  </Modal>)}
              </div>);
          }}</Async>
        </Card>
        <Card title="Where we pay you">
          <>{details.loading && !details.data ? <div className="mut">Loading…</div> : (
            <div className="col">
              {d ? <div className="saved"><span className="ic2"><Icon n="check" /></span><div><b>{d.method === 'upi' ? 'UPI' : 'Bank account'} saved</b><div className="mut">{where}{d.method === 'bank' ? `, ${d.ifsc}` : ''}</div><small className="mut">Saving again replaces it.</small></div></div> : <div className="note warn">Add your details first. We cannot pay you without them.</div>}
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
              <div><button className="btn" disabled={busy || !filled} onClick={async () => {
                const body = method === 'upi' ? { method, upiId: f.upiId ?? '' } : { method, accountName: f.accountName ?? '', accountNumber: f.accountNumber ?? '', ifsc: f.ifsc ?? '' };
                if (await run(() => api('/me/payout-details', { method: 'PUT', body }), 'Details saved')) { details.reload(); setF({}); }
              }}>Save details</button></div>
              <small className="mut">Encrypted. Only the payments team sees them, and only when paying you.</small>
              {role === 'creator' && (
                <div className="col" style={{ gap: 8 }}>
                  <Field label="PAN" hint="Your tax ID. We need it to report your earnings once they pass the yearly tax limit.">
                    <input className="in" value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} placeholder={prof.data?.hasPan ? 'Saved. Enter a new one to replace it.' : 'ABCDE1234F'} maxLength={10} />
                  </Field>
                  <div className="row" style={{ gap: 10 }}>
                    <button className="btn sec" disabled={busy || pan.length < 10} onClick={async () => { if (await run(() => api('/creator/pan', { method: 'PUT', body: { pan } }), 'PAN saved')) { setPan(''); prof.reload(); } }}>Save PAN</button>
                    {prof.data?.hasPan && <span className="pill ok"><Icon n="check" />PAN saved</span>}
                  </div>
                </div>)}
            </div>)}</>
        </Card>
      </div>
      <Card title="Payment history" className="pad0">
        <Async state={reds}>{(r) => r.requests.length === 0 ? <Empty art="payout-sent" title="No payout requests yet" hint="Requests you make will be listed here with their status." /> : (
          <div className="tw"><table className="tbl"><thead><tr><th>Requested</th><th>Amount</th><th>Status</th><th>What happened</th></tr></thead>
            <tbody>{r.requests.map((x) => { const o = outcome(x); return <tr key={x.id}><td>{date(x.requestedAt)}</td><td className="strong">{inr(x.amountPaise)}</td><td><Pill s={x.status} /></td><td className="mut" style={{ maxWidth: 380, whiteSpace: 'normal', color: o?.tone === 'bad' ? 'var(--bad)' : undefined }}>{o?.text}</td></tr>; })}</tbody></table></div>)}
        </Async>
      </Card>
    </Page>
  );
}

/** The first time a creator opens this page after a payout is sent, Arjun celebrates with them. Once per payout. */
function Celebrate({ reqs }: { reqs: Req[] }) {
  const paid = reqs.find((r) => r.status === 'paid' && r.paidAt && Date.now() - new Date(r.paidAt).getTime() < 14 * 86400_000);
  const key = paid ? `rj:celebrated:${paid.id}` : '';
  const [show, setShow] = useState(false);
  useEffect(() => { if (!key) return; try { if (!localStorage.getItem(key)) setShow(true); } catch { /* storage blocked: skip */ } }, [key]);
  if (!paid || !show) return null;
  const done = () => { try { localStorage.setItem(key, '1'); } catch { /* ignore */ } setShow(false); };
  return (
    <div className="celebrate" role="status">
      <Clip name="payout-celebrate" label="Arjun celebrating as coins rain down" className="wide" />
      <div className="cel-t">
        <b>{inr(paid.amountPaise)} is on its way to you</b>
        <span>Sent {date(paid.paidAt!)}{paid.reference ? `, reference ${paid.reference}` : ''}. It usually shows in your account within a day.</span>
        <button className="btn sec sm" onClick={done}>Nice, thanks</button>
      </div>
    </div>
  );
}
