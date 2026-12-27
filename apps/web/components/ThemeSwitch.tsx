'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useToast } from '@/lib/hooks';

export type Theme = 'green' | 'purple' | 'blue';
const KEY = 'rj:theme';
export const THEME_LIST: { id: Theme; name: string; side: string; accent: string }[] = [
  { id: 'green', name: 'Emerald', side: '#0E3B2E', accent: '#2E7D5B' },
  { id: 'purple', name: 'Purple and white', side: '#2A0E3B', accent: '#5B2E7D' },
  { id: 'blue', name: 'Blue and white', side: '#0E223B', accent: '#2E557D' },
];

/** Puts the theme on <html> for dashboard pages, and remembers it on this device so the next load does not flash green. */
export function applyTheme(t: Theme | undefined) {
  const el = document.documentElement;
  if (!t || t === 'green') delete el.dataset.theme; else el.dataset.theme = t;
  try { localStorage.setItem(KEY, t ?? 'green'); } catch { /* private mode */ }
}


function Swatch({ t, size = 44 }: { t: (typeof THEME_LIST)[number]; size?: number }) {
  return (
    <svg width={size} height={Math.round(size * 0.72)} viewBox="0 0 44 32" aria-hidden="true" className="ts-sw">
      <rect width="44" height="32" rx="7" fill="#fff" />
      <rect width="15" height="32" rx="7" fill={t.side} /><rect x="8" width="7" height="32" fill={t.side} />
      <rect x="4" y="6" width="7" height="2.4" rx="1.2" fill="#fff" opacity=".55" /><rect x="4" y="11" width="7" height="2.4" rx="1.2" fill="#fff" opacity=".35" />
      <rect x="19" y="6" width="20" height="9" rx="3" fill={t.side} /><rect x="22" y="9.5" width="9" height="2" rx="1" fill="#fff" opacity=".7" />
      <rect x="19" y="18" width="9" height="8" rx="2.5" fill="#EEF0F3" /><rect x="30" y="18" width="9" height="8" rx="2.5" fill={t.accent} opacity=".85" />
      <rect x=".5" y=".5" width="43" height="31" rx="6.5" fill="none" stroke="rgba(0,0,0,.12)" />
    </svg>
  );
}

/** A small button in the top bar that opens the three themes. Saved to the account, applied at once. */
export function ThemeSwitch({ current, onSaved, inline }: { current?: Theme; onSaved?: () => void; inline?: boolean }) {
  const [open, setOpen] = useState(false);
  const [t, setT] = useState<Theme>(current ?? 'green');
  const toast = useToast();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { setT(current ?? 'green'); }, [current]);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  const pick = async (id: Theme) => {
    const prev = t;
    setT(id); applyTheme(id);
    try { await api('/me/theme', { method: 'PUT', body: { theme: id } }); onSaved?.(); }
    catch { setT(prev); applyTheme(prev); toast('Could not save the theme. Try again.', true); }
  };
  const list = (
    <div className="ts-list" role="radiogroup" aria-label="Dashboard theme">
      {THEME_LIST.map((x) => (
        <button key={x.id} role="radio" aria-checked={t === x.id} className={`ts-opt${t === x.id ? ' on' : ''}`} onClick={() => pick(x.id)}>
          <Swatch t={x} /><span>{x.name}</span>
          <svg className="ts-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </button>))}
    </div>);
  if (inline) return list;
  const cur = THEME_LIST.find((x) => x.id === t)!;
  return (
    <div className="ts" ref={box}>
      <button className="ts-btn" aria-haspopup="true" aria-expanded={open} aria-label={`Theme: ${cur.name}. Change theme`} title="Theme" onClick={() => setOpen((o) => !o)}>
        <Swatch t={cur} size={24} />
      </button>
      {open && <div className="ts-pop"><b>Dashboard theme</b>{list}<small>Saved to your account.</small></div>}
    </div>
  );
}
