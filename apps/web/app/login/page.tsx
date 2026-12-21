'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, ApiError, errorText } from '@/lib/api';
import { clearApiCache } from '@/lib/hooks';
import { AuthFrame } from '@/components/AuthFrame';
import { Field, Icon, PasswordInput } from '@/components/ui';
import { CodeStep } from '@/components/CodeStep';

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [state, setState] = useState<'' | 'blocked'>('');
  const [code, setCode] = useState<{ testCode?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(''); setState('');
    try {
      const { user } = await api<{ user: { role: string } }>('/auth/login', { body: { email, password } });
      clearApiCache(); router.replace(`/${user.role}`);
    } catch (err) {
      setError(errorText(err)); setBusy(false);
      if (err instanceof ApiError && err.code === 'email_unverified') {
        // never finished sign-up: send a fresh code and finish it here
        const r = await api<{ testCode?: string }>('/auth/resend-code', { body: { email } }).catch(() => ({}));
        setError(''); setCode(r as { testCode?: string });
        return;
      }
      if (err instanceof ApiError) setState(err.code === 'account_blocked' ? 'blocked' : '');
    }
  }

  if (code) return <AuthFrame><CodeStep email={email.trim()} testCode={code.testCode} onBack={() => setCode(null)} /></AuthFrame>;

  return (
    <AuthFrame>
      <form onSubmit={submit}>
        <div><h1>Welcome back</h1><p className="mut">Sign in with the email you registered with. Creators, brands and our team all sign in here.</p></div>
        {state === 'blocked' && <div className="statuscard bad" role="alert"><Icon n="shield" /><div><b>This account cannot sign in</b><p>{error}</p></div></div>}
        {error && !state && <div className="note bad" role="alert">{error}</div>}
        <Field label="Email"><input className="in" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><PasswordInput autoComplete="current-password" value={password} onChange={setPassword} /></Field>
        <div className="row" style={{ marginTop: -6 }}><div className="sp" /><Link href="/forgot-password" className="strong" style={{ color: 'var(--pri)' }}>Forgot your password?</Link></div>
        <button className="btn lg" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <div className="divider"><span>New to CreatorPayin?</span></div>
        <div className="grid g2">
          <Link href="/register?as=creator" className="rolelink cr"><span className="rc-ic cr"><Icon n="person" /></span><span><b>Join as a creator</b><small>Earn by sharing links</small></span></Link>
          <Link href="/register?as=brand" className="rolelink br"><span className="rc-ic br"><Icon n="building" /></span><span><b>Register a brand</b><small>Promote a campaign</small></span></Link>
        </div>
      </form>
    </AuthFrame>
  );
}
