'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Field, Page, PasswordInput } from './ui';

const NICHES = ['jobs', 'tech', 'fashion', 'food', 'travel', 'finance', 'education', 'gaming', 'lifestyle', 'business'];
interface Channel { platform: string; url: string; followers?: number }
interface P {
  role: 'creator' | 'brand'; displayName: string; email: string; phone: string | null; status: string;
  city?: string | null; niches?: string[]; channels?: Channel[]; audienceNotes?: string | null; profileStrength?: number; reliabilityScore?: number;
  businessName?: string; businessType?: string | null; contactName?: string | null; website?: string | null; gstin?: string | null; address?: string | null;
}

/** One screen for both roles. Edits are saved to the audit log so the verifying admin can see what changed. */
export function ProfilePage() {
  const p = useApi<P>('/me/profile');
  return (
    <Page title="Profile" icon={p.data?.role === 'brand' ? 'building' : 'person'} tone={p.data?.role === 'brand' ? 'brand' : 'creator'} sub="Keep this up to date. Our team uses it to verify you and match tasks.">
      <Async state={p}>{(d) => <Form key={d.email} d={d} reload={p.reload} />}</Async>
    </Page>
  );
}

function Form({ d, reload }: { d: P; reload: () => void }) {
  const [f, setF] = useState<P>(d);
  useEffect(() => setF(d), [d]);
  const { run, busy } = useAction();
  const set = <K extends keyof P>(k: K, v: P[K]) => setF((x) => ({ ...x, [k]: v }));
  const chans = f.channels ?? [];
  const setChan = (i: number, c: Partial<Channel>) => set('channels', chans.map((x, j) => (j === i ? { ...x, ...c } : x)));
  const save = async () => {
    const body = d.role === 'creator'
      ? { displayName: f.displayName, phone: f.phone || null, city: f.city || null, niches: f.niches ?? [], channels: chans.filter((c) => c.url.trim()).map((c) => ({ platform: c.platform || 'Other', url: c.url.trim(), followers: Number(c.followers) || 0 })), audienceNotes: f.audienceNotes || null }
      : { displayName: f.displayName, phone: f.phone || null, businessName: f.businessName, businessType: f.businessType || null, contactName: f.contactName || null, website: f.website || null, gstin: f.gstin || null, address: f.address || null };
    if (await run(() => api('/me/profile', { method: 'PUT', body }), 'Profile saved')) reload();
  };
  return (
    <div className="grid g21" style={{ alignItems: 'start' }}>
      <div className="col">
        <Card title="About you"><div className="col">
          <div className="grid g2">
            <Field label="Your name"><input className="in" value={f.displayName} onChange={(e) => set('displayName', e.target.value)} /></Field>
            <Field label="Phone"><input className="in" inputMode="tel" value={f.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
          </div>
          <Field label="Email" hint="To change your email, raise a support ticket."><input className="in" value={f.email} disabled /></Field>
        </div></Card>
        {d.role === 'creator' ? (
          <>
            <Card title="Your channels">
              <div className="col">
                {chans.length === 0 && <div className="note">Add at least one channel so we can verify you.</div>}
                {chans.map((c, i) => (
                  <div key={i} className="chan">
                    <Field label="Platform"><input className="in" value={c.platform} onChange={(e) => setChan(i, { platform: e.target.value })} /></Field>
                    <Field label="Link"><input className="in" type="url" placeholder="https://" value={c.url} onChange={(e) => setChan(i, { url: e.target.value })} /></Field>
                    <Field label="Followers"><input className="in" type="number" min={0} value={c.followers ?? ''} onChange={(e) => setChan(i, { followers: Number(e.target.value) })} /></Field>
                    <button type="button" className="btn sec sm" aria-label={`Remove ${c.platform || 'channel'}`} onClick={() => set('channels', chans.filter((_, j) => j !== i))}>Remove</button>
                  </div>))}
                {chans.length < 8 && <div><button type="button" className="btn sec sm" onClick={() => set('channels', [...chans, { platform: '', url: '', followers: 0 }])}>Add a channel</button></div>}
              </div>
            </Card>
            <Card title="What you post about">
              <div className="col">
                <div role="group" aria-label="Topics" className="row wrap" style={{ gap: 8 }}>
                  {NICHES.map((n) => { const on = (f.niches ?? []).includes(n); return (
                    <button type="button" key={n} aria-pressed={on} className={`pill ${on ? 'info' : 'neutral'}`} style={{ padding: '6px 12px' }}
                      onClick={() => set('niches', on ? (f.niches ?? []).filter((x) => x !== n) : [...(f.niches ?? []), n])}>{n}</button>); })}
                </div>
                <div className="grid g2"><Field label="City"><input className="in" value={f.city ?? ''} onChange={(e) => set('city', e.target.value)} /></Field></div>
                <Field label="Your audience" hint="Who watches you, and where. Helps us pick the right tasks."><textarea className="in" rows={3} value={f.audienceNotes ?? ''} onChange={(e) => set('audienceNotes', e.target.value)} /></Field>
              </div>
            </Card>
          </>
        ) : (
          <Card title="Business details" actions={undefined}>
            <div className="col">
              <Field label="Business name"><input className="in" value={f.businessName ?? ''} onChange={(e) => set('businessName', e.target.value)} /></Field>
              <div className="grid g2">
                <Field label="Type of business"><input className="in" value={f.businessType ?? ''} onChange={(e) => set('businessType', e.target.value)} /></Field>
                <Field label="Contact person"><input className="in" value={f.contactName ?? ''} onChange={(e) => set('contactName', e.target.value)} /></Field>
              </div>
              <Field label="Website"><input className="in" type="url" placeholder="https://" value={f.website ?? ''} onChange={(e) => set('website', e.target.value)} /></Field>
              <Field label="GSTIN" hint="Printed on your invoices. A GSTIN from another state means IGST is charged instead of CGST and SGST."><input className="in" value={f.gstin ?? ''} onChange={(e) => set('gstin', e.target.value.toUpperCase())} maxLength={15} /></Field>
              <Field label="Billing address"><textarea className="in" rows={3} value={f.address ?? ''} onChange={(e) => set('address', e.target.value)} /></Field>
            </div>
          </Card>
        )}
        <div><button className="btn" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save profile'}</button></div>
      </div>
      <Card title="Account">
        <div className="col">
          <div><small className="mut">Status</small><div><b>{d.status === 'approved' ? 'Approved' : d.status}</b></div></div>
          {d.role === 'creator' && <>
            <div><small className="mut">Profile strength</small><div><b>{d.profileStrength}%</b> <span className="mut">set by our team after checking your channels</span></div></div>
            <div><small className="mut">Reliability</small><div><b>{d.reliabilityScore}%</b> <span className="mut">higher scores get better tasks first</span></div></div>
            <div className="note">Changes to your channels are visible to our team.</div>
          </>}
        </div>
      </Card>
      <ChangePassword />
    </div>
  );
}

function ChangePassword() {
  const { run, busy } = useAction();
  const [cur, setCur] = useState(''); const [next, setNext] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run(() => api('/auth/password', { method: 'POST', body: { currentPassword: cur, newPassword: next } }), 'Password changed. Other devices were signed out.')) { setCur(''); setNext(''); }
  };
  return (
    <Card title="Password">
      <form className="col" onSubmit={submit}>
        <Field label="Current password"><PasswordInput autoComplete="current-password" value={cur} onChange={setCur} /></Field>
        <Field label="New password" hint="At least 10 characters, with letters and a number."><PasswordInput autoComplete="new-password" minLength={10} value={next} onChange={setNext} /></Field>
        <div><button className="btn sec" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button></div>
      </form>
    </Card>
  );
}
