'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthFrame } from '@/components/AuthFrame';
import { Field, Icon, PasswordInput } from '@/components/ui';
import { api, errorText } from '@/lib/api';

function Form() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/auth/reset', { method: 'POST', body: { token, password } }); setDone(true); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  if (!token) return (
    <div className="col" style={{ width: 'min(440px,100%)', gap: 16 }}>
      <h1 style={{ fontSize: 30 }}>This link is not complete</h1>
      <p className="mut">Open the link from your email again, or ask for a new one.</p>
      <Link className="btn" href="/forgot-password">Send a new link</Link>
    </div>
  );
  if (done) return (
    <div className="col" style={{ width: 'min(440px,100%)', gap: 16 }} role="status">
      <span className="rc-ic big" style={{ background: 'var(--pri-t)', color: 'var(--pri)' }}><Icon n="check" /></span>
      <h1 style={{ fontSize: 30 }}>Password changed</h1>
      <p className="mut">You were signed out everywhere else. Sign in with your new password.</p>
      <Link className="btn" href="/login">Sign in</Link>
    </div>
  );
  return (
    <form onSubmit={submit}>
      <h1>Choose a new password</h1>
      <p className="mut">Pick something you have not used elsewhere. You will be signed out on other devices.</p>
      {error && <div className="note bad" role="alert">{error} <Link href="/forgot-password" className="hm-link">Send a new link</Link></div>}
      <Field label="New password" hint="At least 10 characters, with letters and a number."><PasswordInput autoComplete="new-password" minLength={10} autoFocus value={password} onChange={setPassword} /></Field>
      <button className="btn lg" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
    </form>
  );
}

export default function ResetPassword() {
  return <AuthFrame><Suspense><Form /></Suspense></AuthFrame>;
}
