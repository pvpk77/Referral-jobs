'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, errorText } from '@/lib/api';
import { AuthFrame } from '@/components/AuthFrame';
import { Field, PasswordInput } from '@/components/ui';

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { user } = await api<{ user: { role: string } }>('/auth/login', { body: { email, password } });
      router.replace(`/${user.role}`);
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }

  return (
    <AuthFrame>
      <form onSubmit={submit}>
        <div><h1>Sign in</h1><p className="mut">Welcome back. Pick up where you left off.</p></div>
        <Field label="Email"><input className="in" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><PasswordInput autoComplete="current-password" value={password} onChange={setPassword} /></Field>
        <p style={{ marginTop: -6 }}><Link href="/forgot-password" className="strong" style={{ color: 'var(--pri)' }}>Forgot your password?</Link></p>
        {error && <div className="err" role="alert">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="mut">New here? <Link href="/register?as=creator" className="strong" style={{ color: 'var(--pri)' }}>Join as a creator</Link> or <Link href="/register?as=brand" className="strong" style={{ color: 'var(--pri)' }}>register your brand</Link>.</p>
      </form>
    </AuthFrame>
  );
}
