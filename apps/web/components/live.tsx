'use client';
/* Pieces shared by the creator and brand dashboards: live refresh, the pulse chart, rings, sparklines and pace. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { compact, inr, num } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Icon } from './ui';

export interface Pace { state: 'done' | 'ahead' | 'close' | 'behind' | 'waiting' | 'ended'; projectedPct: number; needPerDay: number; ratePerDay: number; daysLeft: number }
export interface DayPoint { d: string; counted: number; visits: number }
export interface HourPoint { h: string; counted: number; visits: number }

export const istDate = (d: Date | string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', ...o });
export const istHour = (d: Date | string) => new Date(d).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: true }).replace(' ', '').toLowerCase();
export const greet = () => { const h = new Date(Date.now() + 5.5 * 3_600_000).getUTCHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

/** Seconds-level "how long ago", for things that change while you watch. */
export function since(iso: string | number | null | undefined, now = Date.now()) {
  if (!iso) return '';
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400); return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** Loads a path and quietly reloads it every `ms` while the tab is in view, and at once when the tab comes back. */
export function useLive<T>(path: string, ms = 30_000) {
  const s = useApi<T>(path);
  const [at, setAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const reload = s.reload;
  useEffect(() => { if (s.data) setAt(Date.now()); }, [s.data]);
  useEffect(() => {
    const go = () => { if (document.visibilityState === 'visible') void reload(); };
    const t = setInterval(go, ms);
    const tk = setInterval(() => setNow(Date.now()), 5000);
    document.addEventListener('visibilitychange', go);
    window.addEventListener('online', go);
    return () => { clearInterval(t); clearInterval(tk); document.removeEventListener('visibilitychange', go); window.removeEventListener('online', go); };
  }, [reload, ms]);
  return { ...s, at, now, stale: !!s.error && !!s.data };
}

/** "Live, updated 8s ago", or "Reconnecting" when the last refresh failed. */
export const LiveBadge = ({ at, now, stale, dark }: { at: number; now: number; stale?: boolean; dark?: boolean }) => (
  <span className={`dx-live${stale ? ' off' : ''}${dark ? ' dk' : ''}`} role="status" aria-live="off">
    <i aria-hidden="true" />{stale ? 'Reconnecting…' : at ? `Live, updated ${since(at, now)}` : 'Live'}
  </span>
);

/** Shows "+12" for a moment whenever a number grows between refreshes. */
export function useBump(value: number | undefined) {
  const prev = useRef<number | undefined>(undefined);
  const [bump, setBump] = useState<{ n: number; k: number } | null>(null);
  useEffect(() => {
    if (value === undefined) return;
    if (prev.current !== undefined && value > prev.current) {
      setBump({ n: value - prev.current, k: Date.now() });
      const t = setTimeout(() => setBump(null), 2600); prev.current = value; return () => clearTimeout(t);
    }
    prev.current = value;
  }, [value]);
  return bump;
}
export const Bump = ({ b }: { b: { n: number; k: number } | null }) => (b ? <span key={b.k} className="dx-bump" aria-hidden="true">+{num(b.n)}</span> : null);

/** A progress ring with a tick where the minimum is. */
export function TaskRing({ pct, min, size = 64, tone = 'cr' }: { pct: number; min?: number; size?: number; tone?: 'cr' | 'br' | 'em' }) {
  const r = 26, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct));
  const a = ((min ?? 0) / 100) * 2 * Math.PI - Math.PI / 2;
  return (
    <span className={`dx-ring t-${tone}${pct >= 100 ? ' full' : min && pct < min ? ' low' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r={r} className="rt" />
        {p > 0 && <circle cx="32" cy="32" r={r} className="rv" strokeDasharray={`${(p / 100) * c} ${c}`} transform="rotate(-90 32 32)" />}
        {min ? <line x1={32 + Math.cos(a) * 21} y1={32 + Math.sin(a) * 21} x2={32 + Math.cos(a) * 31} y2={32 + Math.sin(a) * 31} className="rm" /> : null}
      </svg>
      <b>{Math.floor(pct)}<small>%</small></b>
    </span>
  );
}

/** Seven days of counted views as a small line, today's point marked. */
export function Spark({ data, tone = 'cr' }: { data: number[]; tone?: 'cr' | 'br' }) {
  if (!data.some((v) => v > 0)) return null;
  const W = 88, H = 28, max = Math.max(1, ...data);
  const pts = data.map((v, i) => [(i / Math.max(1, data.length - 1)) * (W - 4) + 2, H - 3 - (v / max) * (H - 6)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1]!;
  return (
    <svg className={`dx-spark t-${tone}`} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Last 7 days: ${data.join(', ')} counted views`}>
      <path d={`${d} L${last[0]},${H} L2,${H} Z`} className="sa" /><path d={d} className="sl" /><circle cx={last[0]} cy={last[1]} r={3} className="sd" />
    </svg>
  );
}

/** One line on how a running task is pacing against its deadline. */
export function PaceNote({ pace, who }: { pace: Pace | null; who: 'creator' | 'brand' }) {
  if (!pace || pace.state === 'ended') return null;
  const per = (n: number) => `${num(n)} a day`;
  const text: Record<Pace['state'], ReactNode> = {
    done: <>Target reached</>,
    ahead: <>On track, heading for <b>{pace.projectedPct >= 999 ? '999%+' : `${pace.projectedPct}%`}</b></>,
    close: <>Heading for <b>{pace.projectedPct}%</b>. {per(pace.needPerDay)} reaches 100%</>,
    behind: <>Behind. Needs <b>{per(pace.needPerDay)}</b>, getting {per(pace.ratePerDay)}</>,
    waiting: <>{who === 'creator' ? 'Share your link to get the first views' : 'Waiting for the first views'}</>,
    ended: null,
  };
  const ic = pace.state === 'behind' ? 'flag' : pace.state === 'waiting' ? 'clock' : pace.state === 'close' ? 'chart' : 'check';
  return <div className={`dx-pace p-${pace.state}`}><Icon n={ic} /><span>{text[pace.state]}</span></div>;
}

/** What the creator earns if the task ended now, against the full reward, with the minimum marked. */
export function MoneyBar({ eligible, target, minPct, rewardPaise, earnPaise }: { eligible: number; target: number; minPct: number; rewardPaise: number; earnPaise: number }) {
  const pct = Math.min(100, (eligible * 100) / Math.max(1, target));
  const short = Math.max(0, Math.ceil((minPct * target) / 100) - eligible);
  return (
    <div className={`dx-money${short > 0 ? ' below' : ''}`}>
      <div className="dm-t">
        {short > 0 ? <span>Earning starts at {minPct}%. <b>{num(short)} more views</b></span> : <span>Earning <b>{inr(earnPaise)}</b> now</span>}
        <span className="dm-r">{inr(rewardPaise)} at 100%</span>
      </div>
      <div className="dm-bar" role="img" aria-label={`${Math.floor(pct)}% of the target, minimum ${minPct}%`}><i style={{ width: `${pct}%` }} /><em style={{ left: `${minPct}%` }} /></div>
    </div>
  );
}

/** Counted views as a line over all visits as bars, for the last 24 hours or 14 days. Tap or hover to read a point. */
export function PulseChart({ hours, days, dark, tone = 'cr', initial = 'hours', label = 'counted views' }: { hours: HourPoint[]; days: DayPoint[]; dark?: boolean; tone?: 'cr' | 'br'; initial?: 'hours' | 'days'; label?: string }) {
  const [mode, setMode] = useState<'hours' | 'days'>(() => (initial === 'hours' && !hours.some((x) => x.visits) && days.some((x) => x.visits) ? 'days' : initial));
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => { if (e) setW(Math.max(260, Math.round(e.contentRect.width))); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const rows = mode === 'hours' ? hours.map((x) => ({ k: x.h, c: x.counted, v: x.visits })) : days.map((x) => ({ k: x.d, c: x.counted, v: x.visits }));
  const lab = (k: string) => (mode === 'hours' ? istHour(k) : istDate(`${k}T12:00:00+05:30`, { day: 'numeric', month: 'short' }));
  const H = W < 480 ? 150 : 190, L = 30, B = 22, T = 30;
  const max = Math.max(4, ...rows.map((r) => Math.max(r.c, r.v)));
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); const n = Math.ceil(max / p); return (n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; })();
  const n = rows.length, cw = (W - L) / Math.max(1, n);
  const y = (v: number) => T + (H - T - B) * (1 - v / nice);
  const pts = rows.map((r, i) => [L + cw * (i + 0.5), y(r.c)] as const);
  const path = pts.map(([x, yy], i) => { if (!i) return `M${x},${yy}`; const [px, py] = pts[i - 1]!; const mx = (px + x) / 2; return `C${mx},${py} ${mx},${yy} ${x},${yy}`; }).join(' ');
  const every = Math.ceil(n / Math.max(3, Math.floor(W / 74)));
  const h = hover ?? n - 1; const cur = rows[h];
  const total = rows.reduce((a, r) => a + r.c, 0);
  const pick = (clientX: number) => { const el = box.current; if (!el) return; const x = clientX - el.getBoundingClientRect().left; setHover(Math.max(0, Math.min(n - 1, Math.floor((x - L) / cw)))); };
  const gid = `pg-${tone}-${dark ? 'd' : 'l'}`;
  return (
    <div className={`dx-chart${dark ? ' dk' : ''} t-${tone}`}>
      <div className="dc-head">
        <span className="dc-sum"><b>{num(total)}</b> {label} {mode === 'hours' ? 'in the last 24 hours' : 'in 14 days'}</span>
        <div className="dx-seg" role="tablist" aria-label="Chart range">
          <button role="tab" aria-selected={mode === 'hours'} className={mode === 'hours' ? 'on' : ''} onClick={() => { setMode('hours'); setHover(null); }}>24 hours</button>
          <button role="tab" aria-selected={mode === 'days'} className={mode === 'days' ? 'on' : ''} onClick={() => { setMode('days'); setHover(null); }}>14 days</button>
        </div>
      </div>
      <div className="dc-plot" ref={box} onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={() => setHover(null)}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${num(total)} ${label}, ${mode === 'hours' ? 'hour by hour' : 'day by day'}`}>
          <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="g0" /><stop offset="1" className="g1" /></linearGradient></defs>
          {[0, .5, 1].map((f) => <g key={f}><line x1={L} x2={W} y1={y(nice * f)} y2={y(nice * f)} className="dg" /><text x={L - 6} y={y(nice * f) + 4} className="dt" textAnchor="end">{compact(nice * f)}</text></g>)}
          {rows.map((r, i) => <rect key={`${mode}${i}`} x={L + cw * i + cw * .2} width={cw * .6} y={y(r.v)} height={Math.max(0, y(0) - y(r.v))} rx={Math.min(3, cw * .2)} className={`db${i === h ? ' on' : ''}`} />)}
          <path key={`a${mode}`} d={`${path} L${pts[n - 1]?.[0] ?? L},${y(0)} L${pts[0]?.[0] ?? L},${y(0)} Z`} fill={`url(#${gid})`} />
          <path key={`l${mode}`} d={path} className="dl" pathLength={1} />
          {pts[h] && <><line x1={pts[h]![0]} x2={pts[h]![0]} y1={T - 6} y2={y(0)} className="dcur" /><circle cx={pts[h]![0]} cy={pts[h]![1]} r={4.5} className="dd" /></>}
          {hover === null && pts[n - 1] && <circle cx={pts[n - 1]![0]} cy={pts[n - 1]![1]} r={9} className="dpulse" />}
          {rows.map((r, i) => (i % every === (n - 1) % every) && <text key={`t${i}`} x={L + cw * (i + 0.5)} y={H - 5} className="dt" textAnchor="middle">{i === n - 1 ? (mode === 'hours' ? 'now' : 'today') : lab(r.k)}</text>)}
        </svg>
        {cur && <div className="dc-tip" style={{ left: `${Math.min(86, Math.max(14, ((L + cw * (h + 0.5)) / W) * 100))}%` }}><b>{num(cur.c)}</b> counted<small>{num(cur.v)} visits, {h === n - 1 ? (mode === 'hours' ? 'this hour' : 'today') : mode === 'hours' ? `${lab(cur.k)} hour` : lab(cur.k)}</small></div>}
      </div>
    </div>
  );
}

/** Fills the gaps in a per-day list so the chart always shows the last 14 days. */
export function lastDays(rows: { day: string; clicks: number; eligible: number }[], count = 14): DayPoint[] {
  const by = new Map(rows.map((r) => [r.day, r]));
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.now() + 5.5 * 3_600_000 - (count - 1 - i) * 86_400_000).toISOString().slice(0, 10);
    const r = by.get(d); return { d, counted: r?.eligible ?? 0, visits: r?.clicks ?? 0 };
  });
}

/** Opens the phone's share sheet with the caption; copies the link where there is none. */
export async function shareLink(link: string, title: string, brand: string | null, toast: (t: string, bad?: boolean) => void) {
  const text = `${title}${brand ? ` at ${brand}` : ''}. Take a look:`;
  try {
    if (typeof navigator !== 'undefined' && 'share' in navigator) { await navigator.share({ title, text, url: link }); return; }
  } catch (e) { if ((e as Error).name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${text} ${link}`); toast('Caption and link copied. Paste it anywhere.'); } catch { toast('Could not copy. Open the task to copy the link.', true); }
}

/** What happened to every visit: one stacked bar and a list. */
export function VisitMix({ reasons, note }: { reasons: Record<string, number>; note?: ReactNode }) {
  const MAP: [string, string, string][] = [
    ['eligible', 'Counted', 'var(--okc,#22B573)'], ['duplicate', 'Same person again', '#E6A12B'], ['target_met', 'Arrived after the target', '#9DB4D8'],
    ['closed', 'Arrived after the deadline', '#C9CED6'], ['bot', 'Bots and crawlers', '#D8574A'], ['geo', 'Other countries', '#B7A6E0'],
  ];
  const known = new Set(MAP.map((m) => m[0]));
  const parts = [...MAP.map(([k, label, c]) => ({ label, v: reasons[k] ?? 0, c })), ...Object.entries(reasons).filter(([k]) => !known.has(k)).map(([k, v]) => ({ label: k.replace(/_/g, ' '), v, c: '#C9CED6' }))].filter((p) => p.v > 0 || p.label === 'Counted');
  const total = parts.reduce((a, p) => a + p.v, 0);
  if (!total) return <p className="mut" style={{ margin: 0 }}>No visits yet. Every visit is checked, and the result shows here.</p>;
  const pct = Math.round(((reasons.eligible ?? 0) / total) * 100);
  return (
    <>
      <div className="dq-top"><b>{pct}%</b><span>of {num(total)} visits were real, new people and counted</span></div>
      <div className="dq-bar">{parts.map((p) => <i key={p.label} style={{ flexGrow: Math.max(p.v, total * .006), background: p.c }} title={`${p.label}: ${num(p.v)}`} />)}</div>
      <ul className="dq-list">{parts.map((p) => <li key={p.label}><i style={{ background: p.c }} />{p.label}<b>{num(p.v)}</b></li>)}</ul>
      {note && <small className="mut">{note}</small>}
    </>
  );
}
