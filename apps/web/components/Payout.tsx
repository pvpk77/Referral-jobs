'use client';
import { useEffect, useState, type CSSProperties } from 'react';
import { Clip } from './Clip';
import { api } from '@/lib/api';
import { date, inr, ordinal, paiseToRupees, payoutWindow, rupeesToPaise } from '@/lib/format';
import { useAction, useApi, usePayoutDays } from '@/lib/hooks';
import { Async, Field, Icon, Ico3, Modal, Page, Pill } from './ui';

interface Masked { method: 'upi'; upiId: string }
interface MaskedBank { method: 'bank'; accountName: string; accountNumber: string; ifsc: string; bankName?: string }
interface Req { id: string; amountPaise: number; status: string; requestedAt: string; paidAt: string | null; reference: string | null; reason: string | null }
interface Redemptions { windowOpen: boolean; minPaise: number; requests: Req[] }

/** What happened to a request, in words a person can act on. */
function outcome(x: Req): { text: string; tone: 'bad' | 'mut' } | null {
  if (x.status === 'paid') return { text: x.reference ? `Reference ${x.reference}` : 'Paid', tone: 'mut' };
  if (x.status === 'failed') return { text: `The transfer failed and the money is back in your balance.${x.reason ? ` ${x.reason}` : ''} Check your payout details, then request again.`, tone: 'bad' };
  if (x.status === 'rejected') return { text: `Not approved, and the money is back in your balance.${x.reason ? ` Reason: ${x.reason}` : ''}`, tone: 'bad' };
  if (x.status === 'approved') return { text: 'Approved. Payment is on its way within a few days.', tone: 'mut' };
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

  const r = reds.data;
  const amt = amount ? rupeesToPaise(amount) || 0 : 0;
  const bad = !!r && amt > 0 && (amt < r.minPaise || amt > available);
  const short = r ? Math.max(0, r.minPaise - available) : 0;
  const gauge = r ? Math.min(100, Math.floor((available * 100) / Math.max(1, r.minPaise))) : 0;
  const word = role === 'creator' ? 'payout' : 'refund';
  const onDay = win.open ? new Date() : win.on;
  return (
    <Page title={role === 'creator' ? 'Payouts' : 'Refunds'} icon={role === 'creator' ? 'wallet' : 'refund'} tone={role === 'creator' ? 'creator' : 'brand'}>
      <div className="dxp po">
        {role === 'creator' && r && <Celebrate reqs={r.requests} />}
        <section className="dx-pulse po-hero">
          <div className="po-top">
            <div>
              <span className="dp-l">{role === 'creator' ? 'Ready to withdraw' : 'Unused credit you can take back'}</span>
              <div className="dp-big">{inr(available)}</div>
              <span className="dp-s">{!r ? '' : short > 0 ? `${inr(r.minPaise)} is the minimum. ${inr(short)} to go.` : `Above the ${inr(r.minPaise)} minimum.`}</span>
            </div>
            <div className={`po-gauge${short > 0 ? '' : ' ok'}`} style={{ '--p': gauge } as CSSProperties} role="img" aria-label={`${gauge}% of the minimum`}>
              <span>{short > 0 ? `${gauge}%` : <Icon n="check" />}</span><small>{short > 0 ? 'of minimum' : 'ready'}</small>
            </div>
          </div>
          <div className="dp-wallet po-win">
            <div className="po-cal"><small>{istDay(onDay, { month: 'short' }).toUpperCase()}</small><b>{istDay(onDay, { day: 'numeric' })}</b></div>
            <div className="po-wt"><b>{win.open ? 'Requests are open today' : `Requests open in ${win.days} ${win.days === 1 ? 'day' : 'days'}`}</b><small>{ordinal(pd.startDay)}{pd.endDay !== pd.startDay ? ` and ${ordinal(pd.endDay)}` : ''} of every month. We pay within a few days.</small></div>
          </div>
        </section>

        <div className="po-grid">
          <section className={`dx-card po-step${d ? ' done' : ' now'}`}>
            <div className="po-h"><span className="po-n">{d ? <Icon n="check" /> : 1}</span><h3>Where we pay you</h3></div>
            {details.loading && !details.data ? <div className="mut">Loading…</div> : <>
              {d && <div className="pay-card"><span className="pc-chip" /><small>{d.method === 'upi' ? 'UPI' : (d.bankName || 'Bank account')}</small><b>{d.method === 'upi' ? d.upiId : d.accountNumber}</b><span>{d.method === 'bank' ? `${d.accountName}, ${d.ifsc}` : 'Saved'}</span></div>}
              <div className="po-form">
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
                <div className="row pd-save" style={{ gap: 10 }}><button className={d ? 'btn sec' : 'btn'} disabled={busy || !filled} onClick={async () => {
                  const body = method === 'upi' ? { method, upiId: f.upiId ?? '' } : { method, accountName: f.accountName ?? '', accountNumber: f.accountNumber ?? '', ifsc: f.ifsc ?? '' };
                  if (await run(() => api('/me/payout-details', { method: 'PUT', body }), 'Details saved')) { details.reload(); setF({}); }
                }}>{d ? 'Replace details' : 'Save details'}</button><small className="mut"><Icon n="shield" /> Encrypted. Only the payments team sees them.</small></div>
              </div>
              {role === 'creator' && (
                <div className="po-pan">
                  <Field label="PAN" hint="Your tax ID. Needed once your earnings pass the yearly tax limit.">
                    <input className="in" value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} placeholder={prof.data?.hasPan ? 'Saved. Enter a new one to replace it.' : 'ABCDE1234F'} maxLength={10} />
                  </Field>
                  <div className="row" style={{ gap: 10 }}>
                    <button className="btn sec" disabled={busy || pan.length < 10} onClick={async () => { if (await run(() => api('/creator/pan', { method: 'PUT', body: { pan } }), 'PAN saved')) { setPan(''); prof.reload(); } }}>Save PAN</button>
                    {prof.data?.hasPan && <span className="pill ok"><Icon n="check" />PAN saved</span>}
                  </div>
                </div>)}
            </>}
          </section>

          <section className={`dx-card po-step${!d ? ' wait' : ' now'}`}>
            <div className="po-h"><span className="po-n">2</span><h3>Request a {word}</h3></div>
            <Async state={reds} sk="block">{(rr) => (
              <div className="col">
                <div className="po-amt"><em>₹</em><input inputMode="decimal" value={amount} disabled={!rr.windowOpen || !d} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder={paiseToRupees(available)} aria-label="Amount in rupees" /></div>
                <small className={bad ? 'po-neg' : 'mut'}>{!d ? 'Save where we pay you first.' : !rr.windowOpen ? `You can request on the ${ordinal(pd.startDay)}${pd.endDay !== pd.startDay ? ` or ${ordinal(pd.endDay)}` : ''}.` : bad ? (amt < rr.minPaise ? `At least ${inr(rr.minPaise)}.` : `More than your balance of ${inr(available)}.`) : `Between ${inr(rr.minPaise)} and ${inr(available)}.`}</small>
                <div className="row wrap" style={{ gap: 8 }}>
                  <button className="btn" disabled={busy || !rr.windowOpen || !amount || bad || !d} onClick={() => setConfirm(true)}>Review request</button>
                  <button className="btn sec" disabled={!rr.windowOpen || available <= 0 || !d} onClick={() => setAmount(paiseToRupees(available))}>Use full balance</button>
                </div>
                {confirm && (
                  <Modal title="Send this request?" onClose={() => setConfirm(false)}>
                    <div className="col">
                      <div className="stat"><small>You will receive</small><b>{inr(amt)}</b></div>
                      <div className="saved"><span className="ic2"><Icon n="bank" /></span><div><b>{d?.method === 'upi' ? 'UPI' : 'Bank account'}</b><div className="mut">{where}</div></div></div>
                      <small className="mut">Our team checks it and pays within a few days. Declined or failed payouts return to your balance.</small>
                      <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setConfirm(false)}>Cancel</button>
                        <button className="btn" disabled={busy} onClick={async () => { if (await run(() => api('/me/redemptions', { body: { amountPaise: amt } }), 'Request sent')) { setConfirm(false); setAmount(''); reds.reload(); } }}>Send request</button></div>
                    </div>
                  </Modal>)}
              </div>)}
            </Async>
          </section>
        </div>

        <div className="dx-h"><h2>History</h2></div>
        <Async state={reds} sk="list">{(rr) => rr.requests.length === 0
          ? <div className="dx-card dx-quiet art"><Ico3 n={role === 'creator' ? 'ico-receipt' : 'ico-refund'} size={52} /><span>No {word} requests yet. Each request shows here with what happened to it.</span></div>
          : <div className="dx-rows">{rr.requests.map((x) => { const o = outcome(x); const ok = x.status === 'paid'; const no = x.status === 'failed' || x.status === 'rejected'; return (
              <div key={x.id} className={`dx-row${ok ? ' paid' : ''}`}>
                <span className={`dr-ic${ok ? ' ok' : ''}`}><Icon n={ok ? 'bank' : no ? 'x' : 'clock'} /></span>
                <span className="dr-t"><b>{inr(x.amountPaise)}</b><small style={no ? { color: 'var(--bad)', whiteSpace: 'normal' } : { whiteSpace: 'normal' }}>{o?.text}</small></span>
                <span className="dr-r"><Pill s={x.status} /><small>{date(x.requestedAt)}</small></span>
              </div>); })}</div>}
        </Async>
      </div>
    </Page>
  );
}

const istDay = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', ...o });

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
