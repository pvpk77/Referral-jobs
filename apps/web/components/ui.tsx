'use client';
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { LogoMark } from './Logo';

const ICONS: Record<string, string> = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  wallet: 'M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm0 0V6a2 2 0 012-2h11M16 14h2',
  megaphone: 'M3 11v3l12 5V6L3 11zm12-3a4 4 0 010 8M7 14v5',
  tasks: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  trophy: 'M8 4h8v5a4 4 0 01-8 0V4zM8 6H4v1a3 3 0 003 3M16 6h4v1a3 3 0 01-3 3M12 13v4M8 21h8M10 17h4',
  bank: 'M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18',
  help: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 114 2c-.8.6-1.5 1-1.5 2M12 17h.01',
  users: 'M16 20v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 20v-1a4 4 0 00-3-3.9M16 4.1a3.5 3.5 0 010 6.8',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM9 12l2 2 4-4',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 01-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 01-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 012.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 012.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  check: 'M5 12l5 5L20 7',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  out: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9',
  plus: 'M12 5v14M5 12h14',
  card: 'M3 6h18v12H3zM3 10h18',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
};
export const Icon = ({ n }: { n: keyof typeof ICONS | string }) => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[n] ?? ICONS.list} /></svg>
);

export function Page({ title, sub, actions, children }: { title: string; sub?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="page">
      <div className="head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="sp" />{actions}</div>
      {children}
    </div>
  );
}

export const Card = ({ children, className = '', title, actions }: { children: ReactNode; className?: string; title?: string; actions?: ReactNode }) => (
  <section className={`card ${className}`}>
    {title && <div className="row card-h"><h2>{title}</h2><div className="sp" />{actions}</div>}
    {children}
  </section>
);

export const Stat = ({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) => (
  <div className="card stat"><small>{label}</small><b>{value}</b>{note && <small>{note}</small>}</div>
);

const TONE: Record<string, string> = {
  approved: 'ok', paid: 'ok', live: 'ok', completed: 'ok', answered: 'ok', active: 'ok',
  pending: 'warn', open: 'warn', submitted: 'warn', posted: 'warn', claim_requested: 'warn', review: 'warn',
  assigned: 'info', in_progress: 'info', target_reached: 'info',
  rejected: 'bad', failed: 'bad', cancelled: 'bad', suspended: 'bad', expired: 'bad',
};
const LABEL: Record<string, string> = { in_progress: 'In progress', target_reached: 'Target reached', claim_requested: 'Claim sent', posted: 'Waiting for creator' };
export const statusLabel = (s: string) => LABEL[s] ?? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
export const Pill = ({ s, tone }: { s: string; tone?: string }) => (
  <span className={`pill ${tone ?? TONE[s] ?? 'neutral'}`}>{statusLabel(s)}</span>
);

export function Progress({ pct, mark }: { pct: number; mark?: number }) {
  const v = Math.max(0, Math.min(100, pct));
  return (
    <div className={`bar${v >= 100 ? ' full' : ''}`} style={{ '--p': `${v}%` } as CSSProperties} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <i />{mark !== undefined && <u style={{ left: `${mark}%` }} title={`Minimum ${mark}%`} />}
    </div>
  );
}

export function Ring({ pct, label }: { pct: number; label?: string }) {
  const c = 2 * Math.PI * 22;
  return (
    <div className="rw"><svg className="ring" viewBox="0 0 56 56" aria-hidden="true"><circle className="rt" cx="28" cy="28" r="22" /><circle className="rv" cx="28" cy="28" r="22" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(100, pct)) / 100)} /></svg><span>{label ?? `${Math.round(pct)}%`}</span></div>
  );
}

export const Empty = ({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) => (
  <div className="empty"><b>{title}</b>{hint && <span>{hint}</span>}{action}</div>
);

export const Loading = () => (
  <div className="skel" role="status" aria-label="Loading"><i style={{ width: '38%' }} /><i /><i style={{ width: '72%' }} /></div>
);
export const PageLoading = () => (
  <div className="boot" role="status" aria-label="Loading"><LogoMark size={44} /><span className="bar" style={{ '--p': '60%' } as CSSProperties}><i /></span></div>
);
export const ErrorBox = ({ text, retry }: { text: string; retry?: () => void }) => (
  <div className="note bad">{text} {retry && <button className="btn sm sec" onClick={retry} style={{ marginLeft: 8 }}>Try again</button>}</div>
);

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}><h2>{title}</h2>{children}</div>
    </div>
  );
}

/** Password input with a show/hide toggle, so people can check what they typed. */
export function PasswordInput({ value, onChange, autoComplete, minLength, required = true, autoFocus }: { value: string; onChange: (v: string) => void; autoComplete: string; minLength?: number; required?: boolean; autoFocus?: boolean }) {
  const [show, setShow] = useState(false);
  const id = useId();
  return (
    <div className="pw">
      <input id={id} className="in" type={show ? 'text' : 'password'} autoComplete={autoComplete} required={required} minLength={minLength} autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" className="pw-t" aria-pressed={show} aria-controls={id} onClick={() => setShow((s) => !s)}>{show ? 'Hide' : 'Show'}</button>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="lb">{label}{children}{hint && <span className="hint">{hint}</span>}</label>;
}

/** Wraps data loading states so each screen only handles the happy path. */
export function Async<T>({ state, children }: { state: { data: T | null; error: string | null; loading: boolean; reload: () => void }; children: (d: T) => ReactNode }) {
  if (state.loading && !state.data) return <Loading />;
  if (state.error && !state.data) return <ErrorBox text={state.error} retry={state.reload} />;
  if (!state.data) return null;
  return <>{children(state.data)}</>;
}
