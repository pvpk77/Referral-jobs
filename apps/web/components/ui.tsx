'use client';
import type React from 'react';
import { themed, themedFallback, useTheme } from '@/lib/useTheme';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { LogoMark } from './Logo';

const ICONS: Record<string, string> = {
  bell: 'M6 17h12l-1.5-2V10a4.5 4.5 0 00-9 0v5L6 17zM10 20a2 2 0 004 0',
  whatsapp: 'M4 20l1.3-4.2A8 8 0 1112 20a8 8 0 01-3.8-1L4 20zM9 9c0 3 3 6 6 6l1-1.5-2-1-1 .8c-1-.4-1.8-1.200-2.200-2.200l.8-1-1-2L9 9z',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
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
  x: 'M6 6l12 12M18 6L6 18',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01',
  menu: 'M4 7h16M4 12h16M4 17h16',
  upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  out: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9',
  plus: 'M12 5v14M5 12h14',
  card: 'M3 6h18v12H3zM3 10h18',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  person: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21v-1a6 6 0 016-6h4a6 6 0 016 6v1',
  building: 'M5 21V4a1 1 0 011-1h8a1 1 0 011 1v17M15 9h3a1 1 0 011 1v11M3 21h18M9 7h2M9 11h2M9 15h2',
  inbox: 'M3 13l3-8h12l3 8M3 13v6a1 1 0 001 1h16a1 1 0 001-1v-6M3 13h5l1 3h6l1-3h5',
  chev: 'M9 6l6 6-6 6',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6',
  heart: 'M12 20s-7-4.4-9-8.6C1.6 8.4 3.6 5 7 5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.4 0 5.4 3.4 4 6.4-2 4.2-9 8.6-9 8.6z',
  verified: 'M12 2l2.4 2.2 3.2-.4.9 3.1 2.8 1.6-1.1 3 1.1 3-2.8 1.6-.9 3.1-3.2-.4L12 22l-2.4-2.2-3.2.4-.9-3.1L2.7 15.5l1.1-3-1.1-3 2.8-1.6.9-3.1 3.2.4L12 2zM8.5 12l2.4 2.4 4.6-4.8',
  star: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7L12 3z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  idcard: 'M3 6h18v12H3zM7 10h4M7 14h6M15 10h2v4h-2z',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  pin: 'M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11zM12 12a2 2 0 100-4 2 2 0 000 4z',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z',
  tag: 'M3 12V4h8l10 10-8 8L3 12zM7.5 8.5h.01',
  layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3',
  refund: 'M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8M3 3v5h5',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
};
export const Icon = ({ n }: { n: keyof typeof ICONS | string }) => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[n] ?? ICONS.list} /></svg>
);

export function Page({ title, sub, actions, children, icon, tone }: { title: string; sub?: string; actions?: ReactNode; children: ReactNode; icon?: string; tone?: Tone }) {
  return (
    <div className="page">
      <div className="head">
        {icon && <span className={`hic${tone ? ` t-${tone}` : ''}`}><Icon n={icon} /></span>}
        <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="sp" />{actions}
      </div>
      {children}
    </div>
  );
}

export type Tone = 'creator' | 'brand' | 'money' | 'work';
export type Role = 'creator' | 'brand' | 'admin';

const initialsOf = (name: string) => name.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';

/** A person or business. Creators are violet circles, brands blue rounded squares: colour, shape, glyph and label all say which. */
/** A number that counts up to its value the first time it appears, then follows later changes.
 *  Stays still for people who turn off motion. Screen readers get the final value. */
export function CountUp({ value, format = (n: number) => n.toLocaleString('en-IN'), ms = 900, step = 1 }: { value: number; format?: (n: number) => string; ms?: number; step?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef<number | null>(null);
  useEffect(() => {
    const still = typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = from.current ?? 0; from.current = value;
    if (still || start === value) { setShown(value); return; }
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms); const e = 1 - Math.pow(1 - k, 3);
      const v = start + (value - start) * e;
      setShown(k >= 1 ? value : Math.round(v / step) * step);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms, step]);
  return <span className="cu" aria-label={format(value)}><span aria-hidden="true">{format(shown)}</span></span>;
}

/** A picture that shows a tiny blurred preview first, then fades in sharp once it has loaded. */
export function Img({ src, alt, className = '', eager }: { src: string; alt: string; className?: string; eager?: boolean }) {
  const [ok, setOk] = useState(false);
  const lq = src.startsWith('/api/media/') ? `${src}?lq=1` : null;
  return (
    <span className={`bu${ok ? ' in' : ''} ${className}`} style={lq ? ({ '--lq': `url("${lq}")` } as CSSProperties) : undefined}>
      <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onLoad={() => setOk(true)} ref={(el) => { if (el?.complete && el.naturalWidth) setOk(true); }} />
    </span>
  );
}

export function Avatar({ role, name, size = 40, src }: { role: Role; name: string; size?: number; src?: string | null }) {
  return (
    <span className={`av av-${role}${src ? ' pic' : ''}`} style={{ '--s': `${size}px` } as CSSProperties} aria-hidden="true">
      {src ? <><i className="av-i">{initialsOf(name)}</i><img src={src} alt="" loading="lazy" decoding="async" onLoad={(e) => e.currentTarget.classList.add('in')} ref={(el) => { if (el?.complete && el.naturalWidth) el.classList.add('in'); }} /></> : initialsOf(name)}
      {role !== 'admin' && size >= 36 && <span className="g"><Icon n={role === 'creator' ? 'person' : 'building'} /></span>}
    </span>
  );
}

export const RoleBadge = ({ role }: { role: Role }) => (
  <span className={`rb rb-${role}`}><Icon n={role === 'creator' ? 'person' : role === 'brand' ? 'building' : 'shield'} />{role === 'creator' ? 'Creator' : role === 'brand' ? 'Brand' : 'Admin'}</span>
);

export interface SubTab { href: string; label: string; count?: number; tone?: 'creator' | 'brand'; icon?: string; on: boolean }
/** Tabs that live in the URL, so the sidebar sub-items and these tabs always agree. */
export const SubTabs = ({ items, label }: { items: SubTab[]; label: string }) => (
  <nav className="subtabs" aria-label={label}>
    {items.map((t) => (
      <Link key={t.href} href={t.href} scroll={false} className={`st${t.tone ? ` t-${t.tone}` : ''}${t.on ? ' on' : ''}`} aria-current={t.on ? 'page' : undefined}>
        {t.icon && <Icon n={t.icon} />}{t.label}{t.count !== undefined && <span className="n">{t.count}</span>}
      </Link>
    ))}
  </nav>
);

export const Card = ({ children, className = '', title, actions }: { children: ReactNode; className?: string; title?: string; actions?: ReactNode }) => (
  <section className={`card ${className}`}>
    {title && <div className="row card-h"><h2>{title}</h2><div className="sp" />{actions}</div>}
    {children}
  </section>
);

export const Stat = ({ label, value, note, icon, tone }: { label: string; value: ReactNode; note?: ReactNode; icon?: string; tone?: Tone }) => (
  <div className={`card stat${tone ? ` t-${tone}` : ''}${icon ? ' hasic' : ''}`}>{icon && <span className="ic2"><Icon n={icon} /></span>}<small>{label}</small><b>{value}</b>{note && <small>{note}</small>}</div>
);

/** A to-do count that links to where the work is done. Zero reads as calm, anything waiting stands out. */
export const Tile = ({ href, label, count, icon, tone }: { href: string; label: string; count: number; icon: string; tone: Tone }) => (
  <Link href={href} className={`tile t-${tone}${count ? ' hot' : ' zero'}`}>
    <span className="ic2"><Icon n={count ? icon : 'check'} /></span>
    <div><b>{count}</b><small>{label}</small>{!count && <small className="calm">Nothing waiting</small>}</div>
    <span className="go"><Icon n="arrow" /></span>
  </Link>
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

/** A thin horizontal gauge for a 0–100 score, coloured by health like the rings. */
export const Meter = ({ pct }: { pct: number }) => {
  const v = Math.max(0, Math.min(100, pct));
  return <span className="meter" aria-hidden="true"><i className={v >= 70 ? 'hi' : v >= 40 ? 'mid' : 'lo'} style={{ width: `${v}%` }} /></span>;
};

export function Ring({ pct, label }: { pct: number; label?: string }) {
  const c = 2 * Math.PI * 22;
  return (
    <div className="rw"><svg className="ring" viewBox="0 0 56 56" aria-hidden="true"><circle className="rt" cx="28" cy="28" r="22" /><circle className={`rv ${pct >= 70 ? "hi" : pct >= 40 ? "mid" : "lo"}`} cx="28" cy="28" r="22" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(100, pct)) / 100)} style={{ '--c': c } as CSSProperties} /></svg><span>{label ?? `${Math.round(pct)}%`}</span></div>
  );
}

export interface StepItem { label: string; note?: string; state: 'done' | 'now' | 'todo'; art?: string }
/** A real sequence, so it is numbered. Done steps show a tick, the current step is highlighted. */
export const Steps = ({ items, tone, small, className = '' }: { items: StepItem[]; tone?: 'creator' | 'brand'; small?: boolean; className?: string }) => {
  const th = useTheme();
  return (
  <ol className={`steps${tone ? ` t-${tone}` : ''}${small ? ' sm' : ''}${items.length >= 5 ? ' wrap5' : ''} ${className}`}>
    {items.map((s, i) => (
      <li key={i} className={`step ${s.state}`} aria-current={s.state === 'now' ? 'step' : undefined}>
        {s.art ? <span className="dota"><img src={themed(`/icons3d/${s.art}.webp`, th)} onError={themedFallback} alt="" />{s.state === 'done' && <i><Icon n="check" /></i>}</span> : <span className="dotc">{s.state === 'done' ? <Icon n="check" /> : i + 1}</span>}{s.label}{s.note && <small>{s.note}</small>}
      </li>))}
  </ol>
  );
};

/** The illustrations in public/art, one per kind of moment. */
export type Art = 'empty-tasks' | 'empty-campaigns' | 'all-caught-up' | 'payout-sent' | 'claim-approved' | 'verify-pending' | 'account-approved' | 'wallet-low' | 'no-results' | 'offline';
export const ArtImg = ({ art, size = 180 }: { art: Art; size?: number }) => (
  <img className="art-img" src={themed(`/art/${art}.webp`, useTheme())} onError={themedFallback} width={size} height={size} alt="" aria-hidden="true" loading="lazy" decoding="async" />
);
/** A glossy 3D icon from public/icons3d. */
export type Icon3D = 'coin' | 'wallet' | 'megaphone' | 'eye' | 'shield' | 'calendar' | 'chart' | 'link' | 'people' | 'building' | 'trophy' | 'bell' | 'idcard' | 'bank' | 'plane' | 'gift'
  | 'plat-video' | 'plat-reels' | 'plat-photo' | 'plat-chat' | 'plat-blog' | 'plat-audio' | 'ico-invoice' | 'ico-receipt' | 'ico-refund' | 'ico-tax'
  | 'form-link' | 'form-budget' | 'form-creators' | 'form-review' | 'form-sent';
/** A 3D icon. `fb` is shown instead if this art has not been added yet. */
export const Ico3 = ({ n, size = 40, fb }: { n: Icon3D | string; size?: number; fb?: Icon3D }) => {
  const th = useTheme();
  return (
    <img className="ico3" src={themed(`/icons3d/${n}.webp`, th)} width={size} height={size} alt="" aria-hidden="true" loading="lazy" decoding="async"
      onError={(e) => {
        const el = e.currentTarget;
        if (el.getAttribute('src')?.startsWith('/t/')) themedFallback(e);
        else if (fb && !el.dataset.fb) { el.dataset.fb = '1'; el.src = `/icons3d/${fb}.webp`; }
      }} />
  );
};
export const Empty = ({ title, hint, action, art }: { title: string; hint?: string; action?: ReactNode; art?: Art }) => (
  <div className={`empty${art ? ' has-art' : ''}`}>{art && <ArtImg art={art} />}<b>{title}</b>{hint && <span>{hint}</span>}{action}</div>
);

export const Loading = () => <Skeleton kind="list" />;

/** Grey shapes in the layout of what is loading, so the page feels ready before the data arrives. */
export type SkKind = 'list' | 'cards' | 'stats' | 'detail' | 'panel' | 'dashboard' | 'block';
const L = ({ w, h, r }: { w?: string | number; h?: number; r?: number }) => <i className="sk-b" style={{ width: w ?? '100%', height: h ?? 12, borderRadius: r }} />;
const Row = () => <div className="sk-row"><L w={40} h={40} r={99} /><div className="sk-col"><L w="46%" h={13} /><L w="28%" h={10} /></div><L w={64} h={14} /></div>;
const CardSk = () => (
  <div className="sk-card"><div className="sk-row0"><L w={44} h={44} r={99} /><div className="sk-col"><L w="62%" h={13} /><L w="38%" h={10} /></div></div>
    <L h={54} r={12} /><div className="sk-row0"><L w={72} h={22} r={99} /><L w={56} h={22} r={99} /></div></div>
);
export function Skeleton({ kind = 'list', n }: { kind?: SkKind; n?: number }) {
  const many = (k: number, el: (i: number) => ReactNode) => Array.from({ length: n ?? k }, (_, i) => el(i));
  let body: ReactNode;
  switch (kind) {
    case 'cards': body = <div className="sk-grid">{many(6, (i) => <CardSk key={i} />)}</div>; break;
    case 'stats': body = <><div className="sk-kpis">{many(4, (i) => <div key={i} className="sk-kpi"><L w="50%" h={10} /><L w="70%" h={26} /><L w="40%" h={10} /></div>)}</div><div className="sk-card"><L w="30%" h={14} /><L h={180} r={12} /></div></>; break;
    case 'dashboard': body = (
      <div className="sk-dash"><div className="sk-col" style={{ gap: 18 }}>
        <div className="sk-kpis">{many(5, (i) => <div key={i} className="sk-kpi"><L w="55%" h={10} /><L w="65%" h={26} /><L h={28} r={6} /></div>)}</div>
        <div className="sk-card"><L w="22%" h={16} /><L h={220} r={12} /></div>
        <div className="sk-card">{[0, 1, 2].map((i) => <Row key={i} />)}</div></div>
        <div className="sk-col sk-side" style={{ gap: 14 }}>{[0, 1].map((i) => <div key={i} className="sk-card">{[0, 1, 2].map((j) => <Row key={j} />)}</div>)}</div></div>); break;
    case 'detail': body = (
      <div className="sk-col" style={{ gap: 18 }}><div className="sk-card sk-row0" style={{ flexDirection: 'row' }}><L w={72} h={72} r={20} /><div className="sk-col"><L w="34%" h={20} /><L w="22%" h={12} /><L w="48%" h={10} /></div></div>
        <div className="sk-two"><div className="sk-card"><L w="40%" h={14} /><L h={120} r={12} /><L w="70%" /></div><div className="sk-card"><L w="40%" h={14} /><L /><L w="80%" /><L w="60%" /></div></div></div>); break;
    case 'panel': body = <div className="sk-col" style={{ gap: 16, padding: 22 }}><div className="sk-row0"><L w={72} h={72} r={99} /><div className="sk-col"><L w="60%" h={18} /><L w="40%" h={11} /></div></div><L h={90} r={12} /><L w="70%" /><L w="55%" /><L h={60} r={12} /></div>; break;
    case 'block': body = <div className="sk-card"><L w="35%" h={13} /><L h={110} r={10} /></div>; break;
    default: body = <div className="sk-card">{many(5, (i) => <Row key={i} />)}</div>;
  }
  return <div className={`sk sk-${kind}`} role="status" aria-label="Loading" aria-busy="true">{body}</div>;
}
export const PageLoading = () => (
  <div className="boot" role="status" aria-label="Loading"><LogoMark size={44} /><span className="bar" style={{ '--p': '60%' } as CSSProperties}><i /></span></div>
);
export const ErrorBox = ({ text, retry }: { text: string; retry?: () => void }) => (
  <div className="errbox" role="alert"><ArtImg art="offline" size={140} /><div><b>This did not load</b><span>{text}</span>{retry && <button className="btn sm sec" onClick={retry}>Try again</button>}</div></div>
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
export function Async<T>({ state, children, sk = 'list' }: { state: { data: T | null; error: string | null; loading: boolean; reload: () => void }; children: (d: T) => ReactNode; sk?: SkKind }) {
  if (state.loading && !state.data) return <Skeleton kind={sk} />;
  if (state.error && !state.data) return <ErrorBox text={state.error} retry={state.reload} />;
  if (!state.data) return null;
  return <>{children(state.data)}</>;
}

/** An <img> for public icons, covers and illustrations that follows the dashboard theme. */
export function TImg(props: React.ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const th = useTheme();
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  return <img {...props} src={themed(props.src, th)} onError={themedFallback} />;
}
