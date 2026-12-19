'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { api, errorText } from '@/lib/api';
import { AuthFrame } from '@/components/AuthFrame';
import { Field, Icon, PasswordInput, Steps } from '@/components/ui';

const NICHES = ['jobs', 'tech', 'fashion', 'food', 'travel', 'finance', 'education', 'gaming', 'lifestyle', 'business'];

type Kind = 'creator' | 'brand';

function strength(p: string): { n: number; label: string } {
  const n = (p.length >= 10 ? 1 : 0) + (p.length >= 14 ? 1 : 0) + (/[a-z]/i.test(p) && /\d/.test(p) ? 1 : 0) + (/[^a-z0-9]/i.test(p) ? 1 : 0);
  return { n, label: !p ? '' : n <= 1 ? 'Too short or simple' : n === 2 ? 'Okay' : n === 3 ? 'Good' : 'Strong' };
}

function RegisterForm({ kind, setKind }: { kind: Kind; setKind: (k: Kind) => void }) {
  const [f, setF] = useState<Record<string, string>>({});
  const [niches, setNiches] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [agree, setAgree] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const base = { acceptTerms: true, email: f.email, password: f.password, displayName: f.displayName, phone: f.phone || undefined };
      if (kind === 'creator') {
        await api('/auth/register/creator', { body: {
          ...base, city: f.city || undefined, niches,
          channels: f.channelUrl ? [{ platform: f.platform || 'Other', url: f.channelUrl, followers: f.followers ? Number(f.followers) : undefined }] : [],
        } });
      } else {
        await api('/auth/register/brand', { body: { ...base, businessName: f.businessName, website: f.website || undefined, gstin: f.gstin || undefined, businessType: f.businessType || undefined } });
      }
      setDone(true);
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }

  if (done) return (
    <div className="col" style={{ width: 'min(480px,100%)', gap: 20 }} role="status">
      <span className={`rc-ic ${kind === 'creator' ? 'cr' : 'br'} big`}><Icon n="check" /></span>
      <div><h1 style={{ fontSize: 30 }}>You are registered</h1>
        <p className="mut" style={{ marginTop: 6 }}>Our team now checks your {kind === 'creator' ? 'profile and channels' : 'business details and website'}. This usually takes a day. You can sign in as soon as you are approved.</p></div>
      <Steps tone={kind} items={[
        { label: 'Registered', state: 'done' },
        { label: 'We review you', note: 'Usually within a day', state: 'now' },
        { label: kind === 'creator' ? 'Start earning' : 'Start promoting', note: kind === 'creator' ? 'Tasks get assigned' : 'Choose a plan', state: 'todo' },
      ]} />
      <Link className="btn" href="/login">Back to sign in</Link>
    </div>
  );

  return (
    <form onSubmit={submit}>
      <div><h1>Create your account</h1><p className="mut">A person on our team reviews every account before it goes live.</p></div>
      <Steps small tone={kind} items={[{ label: 'Register', state: 'now' }, { label: 'We review you', state: 'todo' }, { label: kind === 'creator' ? 'Start earning' : 'Start promoting', state: 'todo' }]} />
      <div className="roles" role="group" aria-label="I am a">
        <button type="button" aria-pressed={kind === 'creator'} className="rolecard cr" onClick={() => setKind('creator')}><span className="rc-ic cr"><Icon n="person" /></span><span><b>I am a creator</b><small>Share links and get paid</small></span></button>
        <button type="button" aria-pressed={kind === 'brand'} className="rolecard br" onClick={() => setKind('brand')}><span className="rc-ic br"><Icon n="building" /></span><span><b>I am a brand</b><small>Promote and pay for views</small></span></button>
      </div>
      <h2 className="fs">About you</h2>
      <Field label={kind === 'creator' ? 'Your name' : 'Contact person'}><input className="in" required autoFocus value={f.displayName ?? ''} onChange={set('displayName')} /></Field>
      <div className="grid g2">
        <Field label="Email"><input className="in" type="email" required value={f.email ?? ''} onChange={set('email')} /></Field>
        <Field label="Phone"><input className="in" type="tel" value={f.phone ?? ''} onChange={set('phone')} /></Field>
      </div>
      <Field label="Password" hint="At least 10 characters, with letters and a number."><PasswordInput autoComplete="new-password" minLength={10} value={f.password ?? ''} onChange={(v) => setF((x) => ({ ...x, password: v }))} /></Field>
      {f.password && <div className="pwm" aria-live="polite"><div className={`meter s${strength(f.password).n}`}><i className="a" style={{ width: `${Math.max(10, strength(f.password).n * 25)}%` }} /></div><small className="mut">{strength(f.password).label}</small></div>}
      <h2 className="fs">{kind === 'creator' ? 'Your channel' : 'Your business'}</h2>
      {kind === 'creator' ? (
        <>
          <Field label="City"><input className="in" value={f.city ?? ''} onChange={set('city')} /></Field>
          <div role="group" aria-labelledby="niche-l" className="lb">
            <span id="niche-l">What do you post about?</span>
            <div className="row wrap" style={{ gap: 8 }}>
              {NICHES.map((n) => (
                <button type="button" key={n} className={`pill ${niches.includes(n) ? 'info' : 'neutral'}`} style={{ padding: '6px 12px' }}
                  aria-pressed={niches.includes(n)} onClick={() => setNiches((x) => x.includes(n) ? x.filter((y) => y !== n) : [...x, n])}>{n}</button>
              ))}
            </div>
          </div>
          <div className="grid g2">
            <Field label="Main channel link"><input className="in" type="url" placeholder="https://" value={f.channelUrl ?? ''} onChange={set('channelUrl')} /></Field>
            <Field label="Followers"><input className="in" type="number" min={0} value={f.followers ?? ''} onChange={set('followers')} /></Field>
          </div>
        </>
      ) : (
        <>
          <Field label="Business name"><input className="in" required value={f.businessName ?? ''} onChange={set('businessName')} /></Field>
          <div className="grid g2">
            <Field label="Website"><input className="in" type="url" placeholder="https://" value={f.website ?? ''} onChange={set('website')} /></Field>
            <Field label="GSTIN (optional)"><input className="in" value={f.gstin ?? ''} onChange={set('gstin')} /></Field>
          </div>
        </>
      )}
      <label className="row" style={{ gap: 10, alignItems: 'flex-start', fontSize: 14.5 }}>
        <input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
        <span>I agree to the <Link href="/terms" target="_blank" className="strong" style={{ color: 'var(--pri)' }}>terms of service</Link> and <Link href="/privacy" target="_blank" className="strong" style={{ color: 'var(--pri)' }}>privacy policy</Link>.</span>
      </label>
      {error && <div className="err" role="alert">{error}</div>}
      <button className="btn lg" disabled={busy || !agree}>{busy ? 'Creating account…' : 'Create account'}</button>
      <p className="mut" style={{ fontSize: 13.5 }}>{kind === 'creator' ? 'We check your channels and followers.' : 'We check your business identity and website.'} You can sign in as soon as you are approved.</p>
      <p className="mut">Already registered? <Link href="/login" className="strong" style={{ color: 'var(--pri)' }}>Sign in</Link></p>
    </form>
  );
}

function Page() {
  const params = useSearchParams();
  const [kind, setKind] = useState<Kind>(params.get('as') === 'brand' ? 'brand' : 'creator');
  return <AuthFrame tone={kind}><RegisterForm kind={kind} setKind={setKind} /></AuthFrame>;
}

export default function Register() {
  return <Suspense fallback={null}><Page /></Suspense>;
}
