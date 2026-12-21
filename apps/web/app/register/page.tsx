'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { api, errorText } from '@/lib/api';
import { AuthFrame } from '@/components/AuthFrame';
import { Field, Icon, PasswordInput, Steps } from '@/components/ui';
import { CodeStep } from '@/components/CodeStep';

type Kind = 'creator' | 'brand';

function strength(p: string): { n: number; label: string } {
  const n = (p.length >= 10 ? 1 : 0) + (p.length >= 14 ? 1 : 0) + (/[a-z]/i.test(p) && /\d/.test(p) ? 1 : 0) + (/[^a-z0-9]/i.test(p) ? 1 : 0);
  return { n, label: !p ? '' : n <= 1 ? 'Too short or simple' : n === 2 ? 'Okay' : n === 3 ? 'Good' : 'Strong' };
}

function RegisterForm({ kind, setKind }: { kind: Kind; setKind: (k: Kind) => void }) {
  const [f, setF] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ testCode?: string } | null>(null);
  const [agree, setAgree] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const base = { acceptTerms: true, email: f.email, password: f.password, displayName: f.displayName, phone: f.phone || undefined };
      const r = await api<{ testCode?: string }>(`/auth/register/${kind}`, { body: kind === 'brand' ? { ...base, businessName: f.businessName || undefined } : base });
      setDone(r);
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }

  if (done) return <CodeStep email={f.email!.trim()} testCode={done.testCode} onBack={() => setDone(null)} />;

  return (
    <form onSubmit={submit}>
      <div><h1>Create your account</h1><p className="mut">Takes a minute. Look around right away, then verify your account to start {kind === 'creator' ? 'earning' : 'promoting'}.</p></div>
      <Steps small tone={kind} items={[{ label: 'Sign up', state: 'now' }, { label: 'Confirm email', state: 'todo' }, { label: 'Verify account', state: 'todo' }]} />
      <div className="roles" role="group" aria-label="I am a">
        <button type="button" aria-pressed={kind === 'creator'} className="rolecard cr" onClick={() => setKind('creator')}><span className="rc-ic cr"><Icon n="person" /></span><span><b>I am a creator</b><small>Share links and get paid</small></span></button>
        <button type="button" aria-pressed={kind === 'brand'} className="rolecard br" onClick={() => setKind('brand')}><span className="rc-ic br"><Icon n="building" /></span><span><b>I am a brand</b><small>Promote and pay for views</small></span></button>
      </div>
      <Field label={kind === 'creator' ? 'Your name' : 'Contact person'}><input className="in" required autoFocus value={f.displayName ?? ''} onChange={set('displayName')} /></Field>
      <div className="grid g2">
        <Field label="Email"><input className="in" type="email" autoComplete="email" required value={f.email ?? ''} onChange={set('email')} /></Field>
        <Field label="Phone"><input className="in" type="tel" autoComplete="tel" placeholder="+91" value={f.phone ?? ''} onChange={set('phone')} /></Field>
      </div>
      <Field label="Password" hint="At least 10 characters, with letters and a number."><PasswordInput autoComplete="new-password" minLength={10} value={f.password ?? ''} onChange={(v) => setF((x) => ({ ...x, password: v }))} /></Field>
      {f.password && <div className="pwm" aria-live="polite"><div className={`meter s${strength(f.password).n}`}><i className="a" style={{ width: `${Math.max(10, strength(f.password).n * 25)}%` }} /></div><small className="mut">{strength(f.password).label}</small></div>}
      {kind === 'brand' && <Field label="Business name"><input className="in" value={f.businessName ?? ''} onChange={set('businessName')} placeholder="You can add it later" /></Field>}
      <label className="row" style={{ gap: 10, alignItems: 'flex-start', fontSize: 14.5 }}>
        <input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
        <span>I agree to the <Link href="/terms" target="_blank" className="strong" style={{ color: 'var(--pri)' }}>terms of service</Link> and <Link href="/privacy" target="_blank" className="strong" style={{ color: 'var(--pri)' }}>privacy policy</Link>.</span>
      </label>
      {error && <div className="err" role="alert">{error}</div>}
      <button className="btn lg" disabled={busy || !agree}>{busy ? 'Creating account…' : 'Create account'}</button>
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
