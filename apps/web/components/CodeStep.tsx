'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, errorText } from '@/lib/api';
import { Icon } from './ui';

/** Six boxes for the email code, a one-minute wait before a new code can be sent, and sign-in on success. */
export function CodeStep({ email, testCode, onBack }: { email: string; testCode?: string | null; onBack?: () => void }) {
  const router = useRouter();
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(60);
  const [shown, setShown] = useState<string | null>(testCode ?? null);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => { boxes.current[0]?.focus(); }, []);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(t); }, [wait]);

  async function submit(code: string) {
    setBusy(true); setError('');
    try {
      const { user } = await api<{ user: { role: string } }>('/auth/verify-email', { body: { email, code } });
      router.replace(`/${user.role}`);
    } catch (e) { setError(errorText(e)); setBusy(false); setDigits(['', '', '', '', '', '']); boxes.current[0]?.focus(); }
  }
  const put = (i: number, v: string) => {
    const clean = v.replace(/\D/g, '');
    if (clean.length > 1) { // pasted the whole code
      const all = clean.slice(0, 6).split(''); const next = [...all, '', '', '', '', '', ''].slice(0, 6);
      setDigits(next); if (all.length === 6) void submit(all.join('')); else boxes.current[all.length]?.focus();
      return;
    }
    const next = [...digits]; next[i] = clean; setDigits(next);
    if (clean && i < 5) boxes.current[i + 1]?.focus();
    if (next.every((d) => d)) void submit(next.join(''));
  };

  return (
    <div className="col" style={{ gap: 18 }}>
      <span className="rc-ic big cr"><Icon n="mail" /></span>
      <div><h1>Check your email</h1><p className="mut">We sent a 6-digit code to <b>{email}</b>. Enter it to finish signing up.</p></div>
      {shown && <div className="note info">Test mode: email is not set up yet, so here is your code: <b style={{ letterSpacing: '.15em' }}>{shown}</b></div>}
      <div className="otp" role="group" aria-label="6-digit code">
        {digits.map((d, i) => (
          <input key={i} ref={(el) => { boxes.current[i] = el; }} className="in" inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={i === 0 ? 6 : 1}
            aria-label={`Digit ${i + 1}`} value={d} disabled={busy}
            onChange={(e) => put(i, e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Backspace' && !digits[i] && i > 0) boxes.current[i - 1]?.focus(); }} />))}
      </div>
      {error && <div className="err" role="alert">{error}</div>}
      <div className="row wrap" style={{ gap: 10 }}>
        <button type="button" className="btn sec" disabled={wait > 0} onClick={async () => {
          setError('');
          try { const r = await api<{ testCode?: string }>('/auth/resend-code', { body: { email } }); setShown(r.testCode ?? null); setWait(60); }
          catch (e) { setError(errorText(e)); }
        }}>{wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}</button>
        {onBack && <button type="button" className="linkbtn" onClick={onBack}>Use a different email</button>}
      </div>
      <small className="mut">No email? Check spam or promotions. The code works for 15 minutes.</small>
    </div>
  );
}
