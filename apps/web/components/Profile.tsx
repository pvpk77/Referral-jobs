'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useApi, useToast } from '@/lib/hooks';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { uploadPicture } from '@/lib/upload';
import { TImg, Async, Avatar, Field, Icon, Ico3, Modal, PasswordInput, Ring } from './ui';
import { RelRing, TOPIC_ICON, cap, coverOf, platOf } from './MediaKit';
import { compact } from '@/lib/format';
import { completeness, profileChecks } from './Checklist';
import { useMe } from './Shell';

const LANGS = ['English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam', 'Marathi', 'Bengali', 'Gujarati', 'Punjabi'];
const NICHES = ['jobs', 'tech', 'fashion', 'food', 'travel', 'finance', 'education', 'gaming', 'lifestyle', 'business'];
const PLATFORMS = ['Instagram', 'YouTube', 'Facebook', 'X', 'LinkedIn', 'Telegram', 'WhatsApp', 'ShareChat', 'Moj', 'Snapchat', 'Threads', 'Website', 'Other'];
interface Channel { platform: string; url: string; followers?: number }
interface P {
  role: 'creator' | 'brand'; displayName: string; email: string; phone: string | null; status: string;
  city?: string | null; languages?: string[]; avgViews?: number | null; hasPan?: boolean; emailNotifications?: boolean; listed?: boolean; niches?: string[]; channels?: Channel[]; audienceNotes?: string | null; profileStrength?: number; reliabilityScore?: number;
  businessName?: string; businessType?: string | null; contactName?: string | null; website?: string | null; gstin?: string | null; address?: string | null;
}
interface Check { key: string; label: string; ok: string; done: boolean; href: string }

const PLATFORM_HOSTS: [RegExp, string][] = [[/instagram\.com|instagr\.am/, 'Instagram'], [/youtube\.com|youtu\.be/, 'YouTube'], [/facebook\.com|fb\.com/, 'Facebook'], [/linkedin\.com/, 'LinkedIn'], [/(^|\.)x\.com|twitter\.com/, 'X'], [/t\.me|telegram\./, 'Telegram'], [/whatsapp\.com|wa\.me/, 'WhatsApp'], [/sharechat\.com/, 'ShareChat'], [/moj/, 'Moj'], [/snapchat\.com/, 'Snapchat'], [/threads\.net/, 'Threads']];
function platformFromUrl(url: string) { try { const h = new URL(url.trim()).hostname.toLowerCase(); return PLATFORM_HOSTS.find(([re]) => re.test(h))?.[1] ?? ''; } catch { return ''; } }
const badLink = (u: string) => { if (!u.trim()) return false; try { const x = new URL(u.trim()); return !/^https?:$/.test(x.protocol) || !x.hostname.includes('.'); } catch { return true; } };

/** What the form sends, also used to tell whether anything changed. */
function bodyOf(f: P) {
  const chans = f.channels ?? [];
  return f.role === 'creator'
    ? { displayName: f.displayName, phone: f.phone || null, city: f.city || null, languages: f.languages ?? [], avgViews: f.avgViews ? Number(f.avgViews) : null, niches: f.niches ?? [], channels: chans.filter((c) => c.url.trim()).map((c) => ({ platform: c.platform || 'Other', url: c.url.trim(), followers: Number(c.followers) || 0 })), audienceNotes: f.audienceNotes || null }
    : { displayName: f.displayName, phone: f.phone || null, businessName: f.businessName, businessType: f.businessType || null, contactName: f.contactName || null, website: f.website || null, gstin: f.gstin || null, address: f.address || null };
}

/** One screen for both roles: a header with the photo and standing, the details in sections, and the account tools. */
export function ProfilePage() {
  const p = useApi<P>('/me/profile');
  return (
    <div className="page prf-page">
      <Async state={p} sk="detail">{(d) => <Form key={d.email} d={d} reload={p.reload} />}</Async>
    </div>
  );
}

function Form({ d, reload }: { d: P; reload: () => void }) {
  const [f, setF] = useState<P>(d);
  useEffect(() => setF(d), [d]);
  const { run, busy } = useAction();
  const set = <K extends keyof P>(k: K, v: P[K]) => setF((x) => ({ ...x, [k]: v }));
  const chans = f.channels ?? [];
  const anyBad = chans.some((c) => badLink(c.url));
  const dirty = useMemo(() => JSON.stringify(bodyOf(f)) !== JSON.stringify(bodyOf(d)), [f, d]);
  const pay = useApi<unknown>(d.role === 'creator' ? '/me/payout-details' : null);
  const checks: Check[] = d.role === 'creator'
    ? profileChecks({ displayName: f.displayName, phone: f.phone, city: f.city, niches: f.niches, channels: f.channels, audienceNotes: f.audienceNotes, avgViews: f.avgViews }, !!pay.data)
    : brandChecks(f);
  const save = async () => { if (!anyBad && await run(() => api('/me/profile', { method: 'PUT', body: bodyOf(f) }), 'Profile saved')) reload(); };
  return (
    <div className="pf2-wrap">
      <Hero d={d} f={f} checks={checks} reload={reload} />
      <div className="pf2-grid">
        <div className="pf2-main">
          {d.role === 'creator' ? <CreatorSections f={f} set={set} /> : <BrandSections f={f} set={set} />}
        </div>
        <aside className="pf2-side">
          {d.role === 'creator' ? <CreatorKitPreview f={f} /> : <BrandCardPreview name={f.businessName || 'Your business'} type={f.businessType} site={f.website} approved={d.status === 'approved'} />}
          <Security d={d} reload={reload} />
        </aside>
      </div>
      <SaveBar>
        <div className={`pf2-bar${dirty ? ' on' : ''}`} role="region" aria-label="Unsaved changes" aria-hidden={!dirty}>
          <span><Icon n="pending" />{anyBad ? 'Fix the channel link first' : <><i className="long">You have unsaved changes</i><i className="short">Unsaved changes</i></>}</span>
          <button className="btn sec" tabIndex={dirty ? 0 : -1} onClick={() => setF(d)}>Discard</button>
          <button className="btn" tabIndex={dirty ? 0 : -1} disabled={busy || anyBad} onClick={save}>{busy ? 'Saving…' : 'Save profile'}</button>
        </div>
      </SaveBar>
    </div>
  );
}

function SaveBar({ children }: { children: React.ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => setEl(document.body), []);
  return el ? createPortal(children, el) : null;
}

/* ---------- header ---------- */
function Hero({ d, f, checks, reload }: { d: P; f: P; checks: Check[]; reload: () => void }) {
  const { me, reload: reloadMe } = useMe();
  const { run } = useAction();
  const creator = d.role === 'creator';
  const pct = completeness(checks);
  const next = checks.find((c) => !c.done);
  const followers = (f.channels ?? []).reduce((a, c) => a + (Number(c.followers) || 0), 0);
  const name = creator ? f.displayName || 'Your name' : f.businessName || 'Your business';
  const sub = creator ? [f.city, (f.languages ?? []).slice(0, 3).join(', ')].filter(Boolean).join(' · ') || 'Add your city and languages'
    : [f.businessType, f.contactName].filter(Boolean).join(' · ') || 'Add your type of business';
  const approved = d.status === 'approved';
  return (
    <section className="pf2-hero isl" aria-label="Your profile">
      <div className="pf2-id">
        {me && <PhotoButton role={d.role} name={creator ? f.displayName : name} src={me.avatarUrl} onDone={reloadMe} />}
        <div className="pf2-who">
          <h1>{name}</h1>
          <p>{sub}</p>
          <span className={`pf2-st${approved ? ' ok' : ''}`}><Icon n={approved ? 'verified' : 'clock'} />{approved ? (creator ? 'Verified creator' : 'Verified business') : d.status === 'rejected' ? 'Needs changes' : 'Waiting for verification'}</span>
        </div>
        {creator && (
          <label className="pf2-vis">
            <span><b>Visible to brands</b><small>{d.listed !== false ? 'Brands can find you' : 'Hidden from Find creators'}</small></span>
            <button type="button" role="switch" aria-checked={d.listed !== false} aria-label="Show my profile to brands" className={`tgl${d.listed !== false ? ' on' : ''}`}
              onClick={async () => { const v = d.listed === false; if (await run(() => api('/me/profile', { method: 'PUT', body: { listed: v } }), v ? 'Brands can find you' : 'Hidden from brands')) reload(); }}><i /></button>
          </label>)}
      </div>
      {creator ? (
        <div className="pf2-stats">
          <div><small>Followers</small><b>{compact(followers)}</b><em>across {(f.channels ?? []).filter((c) => c.url?.trim()).length || 'no'} channels</em></div>
          <div><small>Average views</small><b>{f.avgViews ? compact(Number(f.avgViews)) : '—'}</b><em>per post</em></div>
          <div className="pf2-ring"><RelRing v={d.reliabilityScore ?? 0} size={46} /><span><small>Reliability</small><em>Higher gets tasks first</em></span></div>
          <div><small>Profile strength</small><b>{d.profileStrength ?? 0}%</b><em>set after we check your channels</em></div>
        </div>
      ) : (
        <div className="pf2-stats br">
          <div><small>Website</small><b className="sm">{hostOf(f.website) || '—'}</b></div>
          <div><small>Contact</small><b className="sm">{f.contactName || '—'}</b><em>{f.phone || 'No phone yet'}</em></div>
          <div><small>Account</small><b className="sm">{d.email}</b></div>
        </div>
      )}
      {pct < 100 && (
        <div className="pf2-done">
          <Ring pct={pct} />
          <span><b>Profile {pct}% complete</b><small>{checks.filter((c) => !c.done).length} left{next ? `. Next: ${next.label.charAt(0).toLowerCase()}${next.label.slice(1)}` : ''}.</small></span>
          <div className="pf2-todo">{checks.filter((c) => !c.done).map((c) => (
            c.href.endsWith('/profile')
              ? <button key={c.key} type="button" onClick={() => document.getElementById(`pf-${c.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>{c.label}</button>
              : <a key={c.key} href={c.href}>{c.label}</a>))}</div>
        </div>)}
    </section>
  );
}

function PhotoButton({ role, name, src, onDone }: { role: 'creator' | 'brand'; name: string; src?: string | null; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <div className="pf2-photo">
      <Avatar role={role} name={name || 'You'} size={96} src={src} />
      <button type="button" className="pf2-cam" disabled={busy} onClick={() => input.current?.click()} aria-label={role === 'brand' ? 'Change logo' : 'Change photo'}>
        <Icon n="upload" /><span>{busy ? 'Uploading…' : src ? 'Change' : role === 'brand' ? 'Add logo' : 'Add photo'}</span>
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={async (e) => {
        const file = e.target.files?.[0]; e.target.value = '';
        if (!file) return;
        setBusy(true);
        try { await uploadPicture(file, 'avatar'); toast(role === 'brand' ? 'Logo saved' : 'Photo saved'); onDone(); }
        catch (err) { toast(err instanceof Error ? err.message : 'Upload failed', true); }
        finally { setBusy(false); }
      }} />
    </div>
  );
}

/* ---------- sections ---------- */
function Sec({ id, title, lead, children }: { id?: string; title: string; lead?: string; children: React.ReactNode }) {
  return <section className="pf2-sec" id={id}><header><h2>{title}</h2>{lead && <p>{lead}</p>}</header>{children}</section>;
}

type Setter = <K extends keyof P>(k: K, v: P[K]) => void;

function CreatorSections({ f, set }: { f: P; set: Setter }) {
  const chans = f.channels ?? [];
  const setChan = (i: number, c: Partial<Channel>) => set('channels', chans.map((x, j) => (j === i ? { ...x, ...c } : x)));
  const toggle = (k: 'niches' | 'languages', v: string) => { const cur = f[k] ?? []; set(k, cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]); };
  return (
    <>
      <Sec id="pf-phone" title="Basics" lead="Our team uses these to reach you. Brands never see your phone or email.">
        <div className="pf2-g2">
          <Field label="Your name"><input className="in" value={f.displayName} onChange={(e) => set('displayName', e.target.value)} /></Field>
          <Field label="Phone" hint={!f.phone?.trim() ? 'We call or message this number to verify you.' : undefined}><input className="in" inputMode="tel" placeholder="+91 98765 43210" value={f.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="City"><input className="in" placeholder="Hyderabad" value={f.city ?? ''} onChange={(e) => set('city', e.target.value)} /></Field>
          <Field label="Email" hint="To change it, raise a support ticket."><input className="in" value={f.email} disabled /></Field>
        </div>
      </Sec>

      <Sec id="pf-channel" title="Your channels" lead="Paste the link to each page or channel. We check the followers before your profile is verified.">
        <div className="pf2-chans">
          {chans.length === 0 && <div className="pf2-empty"><Ico3 n="plat-reels" size={40} /><span>Add at least one channel so we can verify you.</span></div>}
          {chans.map((c, i) => {
            const pl = platOf(c.platform || 'Other');
            const opts = PLATFORMS.includes(c.platform) || !c.platform ? PLATFORMS : [c.platform, ...PLATFORMS];
            return (
              <div key={i} className="pf2-chan">
                <Ico3 n={pl.icon} size={40} />
                <Field label="Platform"><select className="in" value={c.platform || ''} onChange={(e) => setChan(i, { platform: e.target.value })}>
                  {!c.platform && <option value="">Choose</option>}{opts.map((o) => <option key={o} value={o}>{o}</option>)}</select></Field>
                <Field label="Link" hint={badLink(c.url) ? 'Enter the full address, like https://instagram.com/yourname' : undefined}>
                  <input className="in" type="url" placeholder="https://instagram.com/yourname" aria-invalid={badLink(c.url)} value={c.url}
                    onChange={(e) => { const url = e.target.value; const guess = platformFromUrl(url); setChan(i, !c.platform.trim() || /^other$/i.test(c.platform) ? { url, ...(guess ? { platform: guess } : {}) } : { url }); }} /></Field>
                <Field label="Followers"><input className="in" type="number" min={0} inputMode="numeric" value={c.followers || ''} placeholder="0" onChange={(e) => setChan(i, { followers: Number(e.target.value) })} /></Field>
                <button type="button" className="pf2-rm" aria-label={`Remove ${c.platform || 'channel'}`} onClick={() => set('channels', chans.filter((_, j) => j !== i))}><Icon n="x" /></button>
              </div>);
          })}
          {chans.length < 8 && <button type="button" className="pf2-add" onClick={() => set('channels', [...chans, { platform: '', url: '', followers: 0 }])}><Icon n="plus" />Add a channel</button>}
        </div>
      </Sec>

      <Sec id="pf-niches" title="What you post about" lead="We match tasks to these topics. Pick all that fit.">
        <div role="group" aria-label="Topics" className="pf2-chips">
          {NICHES.map((n) => { const on = (f.niches ?? []).includes(n); return (
            <button type="button" key={n} aria-pressed={on} className={`pf2-chip${on ? ' on' : ''}`} onClick={() => toggle('niches', n)}><Icon n={on ? 'check' : TOPIC_ICON[n] ?? 'tag'} />{cap(n)}</button>); })}
        </div>
        <h3 className="pf2-h3">Languages you post in</h3>
        <div role="group" aria-label="Languages" className="pf2-chips">
          {LANGS.map((n) => { const on = (f.languages ?? []).includes(n); return (
            <button type="button" key={n} aria-pressed={on} className={`pf2-chip${on ? ' on' : ''}`} onClick={() => toggle('languages', n)}>{on && <Icon n="check" />}{n}</button>); })}
        </div>
      </Sec>

      <Sec id="pf-audience" title="Your audience" lead="Brands read this when they choose a creator.">
        <div id="pf-views" className="pf2-views">
          <Field label="Average views per post"><span className="pf2-suffix"><input className="in" type="number" min={0} inputMode="numeric" placeholder="3200" value={f.avgViews ?? ''} onChange={(e) => set('avgViews', e.target.value === '' ? null : Number(e.target.value))} /><em>views</em></span></Field>
        </div>
        <Field label="Who follows you"><textarea className="in" rows={3} placeholder="Example: Mostly 18 to 25, students and freshers in Hyderabad and Bengaluru, who follow me for job alerts." value={f.audienceNotes ?? ''} onChange={(e) => set('audienceNotes', e.target.value)} /></Field>
      </Sec>
    </>
  );
}

function BrandSections({ f, set }: { f: P; set: Setter }) {
  return (
    <>
      <Sec id="pf-name" title="Business details" lead="Creators see your business name and type on tasks.">
        <div className="pf2-g2">
          <Field label="Business name"><input className="in" value={f.businessName ?? ''} onChange={(e) => set('businessName', e.target.value)} /></Field>
          <Field label="Type of business"><input className="in" placeholder="Recruitment, retail, education…" value={f.businessType ?? ''} onChange={(e) => set('businessType', e.target.value)} /></Field>
        </div>
        <div id="pf-site"><Field label="Website"><input className="in" type="url" placeholder="https://" value={f.website ?? ''} onChange={(e) => set('website', e.target.value)} /></Field></div>
      </Sec>
      <Sec id="pf-contact" title="Contact" lead="Only our team uses these.">
        <div className="pf2-g2">
          <Field label="Your name"><input className="in" value={f.displayName} onChange={(e) => set('displayName', e.target.value)} /></Field>
          <Field label="Contact person"><input className="in" value={f.contactName ?? ''} onChange={(e) => set('contactName', e.target.value)} /></Field>
          <Field label="Phone"><input className="in" inputMode="tel" placeholder="+91 98765 43210" value={f.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="Email" hint="To change it, raise a support ticket."><input className="in" value={f.email} disabled /></Field>
        </div>
      </Sec>
      <Sec id="pf-addr" title="Billing address" lead="Shown on your payment receipts.">
        <Field label="Billing address"><textarea className="in" rows={3} value={f.address ?? ''} onChange={(e) => set('address', e.target.value)} /></Field>
      </Sec>
    </>
  );
}

function brandChecks(f: P): Check[] {
  return [
    { key: 'name', label: 'Add your business name', ok: 'Business name added', done: !!f.businessName?.trim(), href: '/brand/profile' },
    { key: 'addr', label: 'Add your billing address', ok: 'Billing address added', done: !!f.address?.trim(), href: '/brand/profile' },
    { key: 'contact', label: 'Add a contact person and phone', ok: 'Contact added', done: !!f.contactName?.trim() && !!f.phone?.trim(), href: '/brand/profile' },
    { key: 'site', label: 'Add your website', ok: 'Website added', done: !!f.website?.trim(), href: '/brand/profile' },
  ];
}
const hostOf = (site?: string | null) => { try { return site ? new URL(site).hostname.replace(/^www\./, '') : ''; } catch { return ''; } };

/* ---------- side ---------- */
function Security({ d, reload }: { d: P; reload: () => void }) {
  const router = useRouter();
  const { run, busy } = useAction();
  const [ask, setAsk] = useState(false);
  const [cur, setCur] = useState(''); const [next, setNext] = useState('');
  const exportData = async () => {
    const res = await fetch('/api/me/export', { credentials: 'same-origin' });
    if (!res.ok) return;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a'); a.href = url; a.download = 'my-creatorpayin-data.json'; a.click(); URL.revokeObjectURL(url);
  };
  const changePw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run(() => api('/auth/password', { method: 'POST', body: { currentPassword: cur, newPassword: next } }), 'Password changed. Other devices were signed out.')) { setCur(''); setNext(''); }
  };
  return (
    <section className="pf2-card">
      <h2>Account and security</h2>
      <div className="pf2-row">
        <span><b>Email me about updates</b><small>Tasks, approvals and payouts. Password emails are always sent.</small></span>
        <button type="button" role="switch" aria-checked={d.emailNotifications !== false} aria-label="Email me about updates" className={`tgl${d.emailNotifications !== false ? ' on' : ''}`}
          onClick={async () => { const v = d.emailNotifications === false; if (await run(() => api('/me/profile', { method: 'PUT', body: { emailNotifications: v } }), v ? 'Emails are on' : 'Emails are off')) reload(); }}><i /></button>
      </div>
      <form className="pf2-pw" onSubmit={changePw}>
        <b>Change password</b>
        <Field label="Current password"><PasswordInput autoComplete="current-password" value={cur} onChange={setCur} /></Field>
        <Field label="New password" hint="At least 10 characters, with letters and a number."><PasswordInput autoComplete="new-password" minLength={10} value={next} onChange={setNext} /></Field>
        <div><button className="btn sec sm" disabled={busy || !cur || !next}>{busy ? 'Saving…' : 'Change password'}</button></div>
      </form>
      <div className="pf2-tools">
        <button className="pf2-tool" disabled={busy} onClick={async () => { if (await run(() => api('/auth/logout-all', { method: 'POST', body: {} }), 'Signed out everywhere')) router.replace('/login'); }}><Icon n="out" />Sign out everywhere</button>
        {d.role === 'creator' && <button className="pf2-tool" onClick={exportData}><Icon n="download" />Download my data</button>}
        <button className="pf2-tool bad" onClick={() => setAsk(true)}><Icon n="x" />Delete my account</button>
      </div>
      {ask && (
        <Modal title="Ask us to delete your account" onClose={() => setAsk(false)}>
          <div className="col">
            <p style={{ margin: 0 }}>This sends a request to our team. Any balance is paid out first, then your account and personal details are removed. Records we must keep by law stay.</p>
            <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setAsk(false)}>Keep my account</button>
              <button className="btn danger" disabled={busy} onClick={async () => { if (await run(() => api('/support/tickets', { body: { subject: 'Account deletion request', body: `Please delete my account (${d.email}). I understand any balance is paid out first.` } }), 'Request sent. We will reply in Support.')) setAsk(false); }}>Send request</button></div>
          </div>
        </Modal>)}
    </section>
  );
}

/** The brand as creators meet it on a task, updated as the form is filled in. */
function BrandCardPreview({ name, type, site, approved }: { name: string; type?: string | null; site?: string | null; approved: boolean }) {
  const logo = useMe().me?.avatarUrl;
  const host = hostOf(site);
  return (
    <section className="bcp isl" aria-label="How creators see your business">
      <small className="np-cap">How creators see you</small>
      <div className="bcp-card">
        <Avatar role="brand" name={name} size={64} src={logo} />
        <div className="bcp-t">
          <b>{name}{approved && <span className="bcp-v"><Icon n="verified" />Verified business</span>}</b>
          <span>{[type, host].filter(Boolean).join(', ') || 'Add your type of business and website'}</span>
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
      <TImg className="ckp-cover" src={coverOf(f.niches ?? [])} alt="" />
      <small className="ckp-cap">How brands see you</small>
      <div className="ckp-body">
        <Avatar role="creator" name={f.displayName || 'You'} size={72} src={me?.avatarUrl} />
        <div className="ckp-id"><b>{f.displayName || 'Your name'}</b><span>{[f.city, (f.languages ?? []).slice(0, 2).join(', ')].filter(Boolean).join(', ') || 'Add your city and languages'}</span></div>
        {typeof f.reliabilityScore === 'number' && <RelRing v={f.reliabilityScore} />}
      </div>
      <div className="ckp-ch">{chans.length === 0 ? <span className="mut">Add a channel so brands can see your reach.</span> : chans.map((c, i) => { const pl = platOf(c.platform || 'Other'); return (
        <span key={i}><Ico3 n={pl.icon} size={24} />{pl.label}<b>{Number(c.followers) ? compact(Number(c.followers)) : '—'}</b></span>); })}</div>
      <div className="ckp-foot"><span><b>{compact(followers)}</b> followers</span><span><b>{f.avgViews ? compact(Number(f.avgViews)) : 'Not shared'}</b> avg views</span>
        {(f.niches ?? []).length > 0 && <span className="mk-tags">{(f.niches ?? []).slice(0, 3).map((n) => <span key={n}>{cap(n)}</span>)}</span>}</div>
      <small className="ckp-note">Brands never see your links, phone or email.</small>
    </section>
  );
}
