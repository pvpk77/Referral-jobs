'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { useRouter } from 'next/navigation';
import { Async, Avatar, Card, Field, Icon, Ico3, Modal, Page, PasswordInput, Ring } from './ui';
import { RelRing, cap, coverOf, platOf } from './MediaKit';
import { compact } from '@/lib/format';
import { ChecklistView, completeness, profileChecks } from './Checklist';
import { PhotoPicker } from './Verify';
import { useMe } from './Shell';

const LANGS = ['English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam', 'Marathi', 'Bengali', 'Gujarati', 'Punjabi'];
const NICHES = ['jobs', 'tech', 'fashion', 'food', 'travel', 'finance', 'education', 'gaming', 'lifestyle', 'business'];
interface Channel { platform: string; url: string; followers?: number }
interface P {
  role: 'creator' | 'brand'; displayName: string; email: string; phone: string | null; status: string;
  city?: string | null; languages?: string[]; avgViews?: number | null; hasPan?: boolean; emailNotifications?: boolean; listed?: boolean; niches?: string[]; channels?: Channel[]; audienceNotes?: string | null; profileStrength?: number; reliabilityScore?: number;
  businessName?: string; businessType?: string | null; contactName?: string | null; website?: string | null; gstin?: string | null; address?: string | null;
}

/** One screen for both roles. Edits are saved to the audit log so the verifying admin can see what changed. */
const PLATFORM_HOSTS: [RegExp, string][] = [[/instagram\.com|instagr\.am/, 'Instagram'], [/youtube\.com|youtu\.be/, 'YouTube'], [/facebook\.com|fb\.com/, 'Facebook'], [/linkedin\.com/, 'LinkedIn'], [/(^|\.)x\.com|twitter\.com/, 'X'], [/t\.me|telegram\./, 'Telegram'], [/whatsapp\.com|wa\.me/, 'WhatsApp'], [/sharechat\.com/, 'ShareChat'], [/moj/, 'Moj'], [/snapchat\.com/, 'Snapchat'], [/threads\.net/, 'Threads']];
function platformFromUrl(url: string) { try { const h = new URL(url.trim()).hostname.toLowerCase(); return PLATFORM_HOSTS.find(([re]) => re.test(h))?.[1] ?? ''; } catch { return ''; } }

export function ProfilePage() {
  const p = useApi<P>('/me/profile');
  return (
    <Page title="Profile" icon={p.data?.role === 'brand' ? 'building' : 'person'} tone={p.data?.role === 'brand' ? 'brand' : 'creator'}>
      <Async state={p} sk="detail">{(d) => <Form key={d.email} d={d} reload={p.reload} />}</Async>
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
  const badLink = (u: string) => { if (!u.trim()) return false; try { const x = new URL(u.trim()); return !/^https?:$/.test(x.protocol) || !x.hostname.includes('.'); } catch { return true; } };
  const anyBad = chans.some((c) => badLink(c.url));
  const save = async () => {
    if (anyBad) return;
    const body = d.role === 'creator'
      ? { displayName: f.displayName, phone: f.phone || null, city: f.city || null, languages: f.languages ?? [], avgViews: f.avgViews ? Number(f.avgViews) : null, niches: f.niches ?? [], channels: chans.filter((c) => c.url.trim()).map((c) => ({ platform: c.platform || 'Other', url: c.url.trim(), followers: Number(c.followers) || 0 })), audienceNotes: f.audienceNotes || null }
      : { displayName: f.displayName, phone: f.phone || null, businessName: f.businessName, businessType: f.businessType || null, contactName: f.contactName || null, website: f.website || null, gstin: f.gstin || null, address: f.address || null };
    if (await run(() => api('/me/profile', { method: 'PUT', body }), 'Profile saved')) reload();
  };
  return (
    <div className="grid g21" style={{ alignItems: 'start' }}>
      <div className="col">
        {d.role === 'creator' && <CreatorKitPreview f={f} />}
        {d.role === 'brand' && <BrandCardPreview name={f.businessName || 'Your business'} type={f.businessType} site={f.website} approved={d.status === 'approved'} />}
        <Card title="About you"><div className="col">
          <div className="grid g2">
            <Field label="Your name"><input className="in" value={f.displayName} onChange={(e) => set('displayName', e.target.value)} /></Field>
            <Field label="Phone" hint={d.role === 'creator' && !f.phone?.trim() ? 'Our team calls or messages this number to verify you.' : undefined}><input className="in" inputMode="tel" placeholder="+91 98765 43210" value={f.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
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
                    <Field label="Platform"><input className="in" value={c.platform} onChange={(e) => setChan(i, { platform: e.target.value })} placeholder="Instagram" /></Field>
                    <Field label="Link" hint={badLink(c.url) ? 'Enter the full address, like https://instagram.com/yourname' : undefined}><input className="in" type="url" placeholder="https://instagram.com/yourname" aria-invalid={badLink(c.url)} value={c.url} onChange={(e) => { const url = e.target.value; const guess = platformFromUrl(url); setChan(i, !c.platform.trim() || /^other$/i.test(c.platform) ? { url, ...(guess ? { platform: guess } : {}) } : { url }); }} /></Field>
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
                <div role="group" aria-label="Languages" className="row wrap" style={{ gap: 8 }}>
                  {LANGS.map((n) => { const on = (f.languages ?? []).includes(n); return (
                    <button type="button" key={n} aria-pressed={on} className={`pill ${on ? 'info' : 'neutral'}`} style={{ padding: '6px 12px' }}
                      onClick={() => set('languages', on ? (f.languages ?? []).filter((x) => x !== n) : [...(f.languages ?? []), n])}>{n}</button>); })}
                </div>
                <div className="grid g2">
                  <Field label="City"><input className="in" value={f.city ?? ''} onChange={(e) => set('city', e.target.value)} /></Field>
                  <Field label="Average views per post"><input className="in" type="number" min={0} inputMode="numeric" value={f.avgViews ?? ''} onChange={(e) => set('avgViews', e.target.value === '' ? null : Number(e.target.value))} /></Field>
                </div>
                <Field label="Your audience"><textarea className="in" rows={3} placeholder="Example: Mostly 18 to 25, students and freshers in Hyderabad and Bengaluru, who follow me for job alerts." value={f.audienceNotes ?? ''} onChange={(e) => set('audienceNotes', e.target.value)} /></Field>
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
        <div><button className="btn" disabled={busy || anyBad} onClick={save}>{busy ? 'Saving…' : 'Save profile'}</button></div>
      </div>
      <div className="col">
        <MyPhoto />
        {d.role === 'creator' ? <Completeness f={f} /> : <BrandChecklist f={f} />}
        <Card title="Account">
          <div className="col">
            <div><small className="mut">Status</small><div><b>{d.status === 'approved' ? 'Approved' : d.status}</b></div></div>
            {d.role === 'creator' && <>
              <div><small className="mut">Profile strength</small><div><b>{d.profileStrength}%</b> <span className="mut">set by our team after checking your channels</span></div></div>
              <div><small className="mut">Reliability</small><div><b>{d.reliabilityScore}%</b></div></div>
            </>}
          </div>
        </Card>
      </div>
      <ChangePassword />
      <AccountTools d={d} reload={reload} />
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

function Completeness({ f }: { f: P }) {
  const pay = useApi<unknown>('/me/payout-details');
  const checks = profileChecks({ displayName: f.displayName, phone: f.phone, city: f.city, niches: f.niches, channels: f.channels, audienceNotes: f.audienceNotes, avgViews: f.avgViews }, !!pay.data);
  return (
    <Card title="Profile checklist">
      <div className="col" style={{ '--ckc': 'var(--em-3)' } as React.CSSProperties}>
        <div className="row" style={{ gap: 14 }}><Ring pct={completeness(checks)} /><div><b>{completeness(checks)}% complete</b><div className="mut">{checks.every((c) => c.done) ? 'All set.' : 'A full profile gets matched to tasks sooner.'}</div></div></div>
        <ChecklistView checks={checks} />
      </div>
    </Card>
  );
}

function AccountTools({ d, reload }: { d: P; reload: () => void }) {
  const router = useRouter();
  const { run, busy } = useAction();
  const [ask, setAsk] = useState(false);
  const exportData = async () => {
    const res = await fetch('/api/me/export', { credentials: 'same-origin' });
    if (!res.ok) return;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a'); a.href = url; a.download = 'my-creatorpayin-data.json'; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <Card title="Notifications and data">
      <div className="col">
        {d.role === 'creator' && <label className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
          <input type="checkbox" checked={d.listed !== false} onChange={async (e) => { if (await run(() => api('/me/profile', { method: 'PUT', body: { listed: e.target.checked } }), e.target.checked ? 'Brands can find you' : 'Hidden from brands')) reload(); }} />
          <span><b>Show my profile to brands</b><div className="mut">Brands see your photo, topics, follower counts and results. Never your links, email or phone.</div></span>
        </label>}
        <label className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
          <input type="checkbox" checked={d.emailNotifications !== false} onChange={async (e) => { if (await run(() => api('/me/profile', { method: 'PUT', body: { emailNotifications: e.target.checked } }), e.target.checked ? 'Emails are on' : 'Emails are off')) reload(); }} />
          <span><b>Email me about updates</b><div className="mut">Tasks, approvals and payouts. The bell always shows them, and password emails are always sent.</div></span>
        </label>
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn sec sm" disabled={busy} onClick={async () => { if (await run(() => api('/auth/logout-all', { method: 'POST', body: {} }), 'Signed out everywhere')) router.replace('/login'); }}><Icon n="out" />Sign out everywhere</button>
          {d.role === 'creator' && <button className="btn sec sm" onClick={exportData}><Icon n="download" />Download my data</button>}
          <button className="btn sec sm" onClick={() => setAsk(true)}>Delete my account</button>
        </div>
      </div>
      {ask && (
        <Modal title="Ask us to delete your account" onClose={() => setAsk(false)}>
          <div className="col">
            <p style={{ margin: 0 }}>This sends a request to our team. Any balance is paid out first, then your account and personal details are removed. Records we must keep for tax stay.</p>
            <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setAsk(false)}>Keep my account</button>
              <button className="btn danger" disabled={busy} onClick={async () => { if (await run(() => api('/support/tickets', { body: { subject: 'Account deletion request', body: `Please delete my account (${d.email}). I understand any balance is paid out first.` } }), 'Request sent. We will reply in Support.')) setAsk(false); }}>Send request</button></div>
          </div>
        </Modal>)}
    </Card>
  );
}

function BrandChecklist({ f }: { f: P }) {
  const checks = [
    { key: 'name', label: 'Add your business name', ok: 'Business name added', done: !!f.businessName?.trim(), href: '/brand/profile' },
    { key: 'gst', label: 'Add your GSTIN so invoices carry it', ok: 'GSTIN added', done: !!f.gstin?.trim(), href: '/brand/profile' },
    { key: 'addr', label: 'Add your billing address', ok: 'Billing address added', done: !!f.address?.trim(), href: '/brand/profile' },
    { key: 'contact', label: 'Add a contact person and phone', ok: 'Contact added', done: !!f.contactName?.trim() && !!f.phone?.trim(), href: '/brand/profile' },
    { key: 'site', label: 'Add your website', ok: 'Website added', done: !!f.website?.trim(), href: '/brand/profile' },
  ];
  return (
    <Card title="Profile checklist">
      <div className="col">
        <div className="row" style={{ gap: 14 }}><Ring pct={completeness(checks)} /><div><b>{completeness(checks)}% complete</b><div className="mut">{checks.every((c) => c.done) ? 'All set. Invoices will carry your GSTIN and address.' : 'GSTIN and address appear on every invoice and cannot be added to old ones.'}</div></div></div>
        <ChecklistView checks={checks} />
      </div>
    </Card>
  );
}

function MyPhoto() {
  const { me, reload } = useMe();
  if (!me || me.role === 'admin') return null;
  return <Card><PhotoPicker me={me} onDone={reload} /></Card>;
}

/** The brand as creators meet it on a task, updated as the form is filled in. */
function BrandCardPreview({ name, type, site, approved }: { name: string; type?: string | null; site?: string | null; approved: boolean }) {
  const logo = useMe().me?.avatarUrl;
  let host = '';
  try { host = site ? new URL(site).hostname.replace(/^www\./, '') : ''; } catch { host = ''; }
  return (
    <section className="bcp" aria-label="How creators see your business">
      <small className="np-cap">How creators see you</small>
      <div className="bcp-card">
        <Avatar role="brand" name={name} size={64} src={logo} />
        <div className="bcp-t">
          <b>{name}{approved && <span className="bcp-v"><Icon n="verified" />Verified business</span>}</b>
          <span>{[type, host].filter(Boolean).join(', ') || 'Add your type of business and website below'}</span>
        </div>
      </div>
    </section>
  );
}

/** The creator's media kit as brands see it in Find creators, updated as the form is filled in. */
function CreatorKitPreview({ f }: { f: P }) {
  const { me } = useMe();
  const chans = (f.channels ?? []).filter((c) => c.url?.trim() || c.platform).slice(0, 3);
  const followers = (f.channels ?? []).reduce((a, c) => a + (Number(c.followers) || 0), 0);
  return (
    <section className="ckp" aria-label="How brands see you">
      <img className="ckp-cover" src={coverOf(f.niches ?? [])} alt="" />
      <small className="ckp-cap">How brands see you in Find creators</small>
      <div className="ckp-body">
        <Avatar role="creator" name={f.displayName || 'You'} size={72} src={me?.avatarUrl} />
        <div className="ckp-id"><b>{f.displayName || 'Your name'}</b><span>{[f.city, (f.languages ?? []).slice(0, 2).join(', ')].filter(Boolean).join(', ') || 'Add your city and languages'}</span></div>
        {typeof f.reliabilityScore === 'number' && <RelRing v={f.reliabilityScore} />}
      </div>
      <div className="ckp-ch">{chans.length === 0 ? <span className="mut">Add a channel below so brands can see your reach.</span> : chans.map((c, i) => { const pl = platOf(c.platform || 'Other'); return (
        <span key={i}><Ico3 n={pl.icon} size={24} />{pl.label}<b>{Number(c.followers) ? compact(Number(c.followers)) : '—'}</b></span>); })}</div>
      <div className="ckp-foot"><span><b>{compact(followers)}</b> followers</span><span><b>{f.avgViews ? compact(Number(f.avgViews)) : 'Not shared'}</b> avg views</span>
        {(f.niches ?? []).length > 0 && <span className="mk-tags">{(f.niches ?? []).slice(0, 3).map((n) => <span key={n}>{cap(n)}</span>)}</span>}</div>
    </section>
  );
}
