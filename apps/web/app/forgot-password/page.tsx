'use client';
import Link from 'next/link';
import { useState } from 'react';
import { AuthFrame } from '@/components/AuthFrame';
import { Field, Icon } from '@/components/ui';
import { api, errorText } from '@/lib/api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/auth/forgot', { method: 'POST', body: { email } }); setSent(true); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  return (
    <AuthFrame>
      {sent ? (
        <div className="col" style={{ width: 'min(440px,100%)', gap: 16 }} role="status">
          <span className="rc-ic big" style={{ background: 'var(--pri-t)', color: 'var(--pri)' }}><Icon n="mail" /></span>
          <h1 style={{ fontSize: 30 }}>Check your email</h1>
          <p>If <b>{email}</b> has an approved account, we sent a link to choose a new password. It works for 1 hour and only once.</p>
          <p className="mut">Nothing there? Check your spam folder, or try again in a few minutes.</p>
          <Link className="btn sec" href="/login">Back to sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit}>
          <span className="rc-ic big" style={{ background: 'var(--pri-t)', color: 'var(--pri)' }}><Icon n="mail" /></span>
          <h1>Forgot your password?</h1>
          <p className="mut">Enter your email and we will send you a link to choose a new one.</p>
          {error && <div className="note bad" role="alert">{error}</div>}
          <Field label="Email"><input className="in" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <button className="btn lg" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
          <p className="mut"><Link href="/login" className="hm-link">Back to sign in</Link></p>
        </form>
      )}
    </AuthFrame>
  );
}
