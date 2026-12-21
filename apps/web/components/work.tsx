'use client';
/**
 * Shared pieces for the admin work pages (campaigns, tasks, claims, payouts):
 * a stage pipeline that doubles as the filter, a list + detail workspace, and small visuals.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, type ReactNode } from 'react';
import { Icon } from './ui';
import { BarChart } from './adminbits';
import { useApi } from '@/lib/hooks';
import { num } from '@/lib/format';


export interface Stage { key: string; label: string; count: number | null; sub?: string; tone?: 'warn' | 'ok' | 'bad' | 'info' | 'money' }

/** Stages left to right, joined by arrows. The selected one is the filter. */
export function Pipeline({ stages, value, onChange, label }: { stages: Stage[]; value: string; onChange: (k: string) => void; label: string }) {
  return (
    <div className="pipe" role="tablist" aria-label={label}>
      {stages.map((s, i) => (
        <button key={s.key} role="tab" aria-selected={value === s.key} className={`pst t-${s.tone ?? 'info'}${value === s.key ? ' on' : ''}${s.count ? '' : ' zero'}`} onClick={() => onChange(s.key)}>
          <span className="pst-n">{s.count ?? '…'}</span>
          <span className="pst-l">{s.label}</span>
          {s.sub && <span className="pst-s">{s.sub}</span>}
          {i < stages.length - 1 && <span className="pst-arrow" aria-hidden="true" />}
        </button>))}
    </div>
  );
}

/** The selected item lives in the URL (?p=id), so back/forward and links work. */
export function useSelected(): [string | null, (id: string | null) => void] {
  const router = useRouter(); const sp = useSearchParams();
  const open = sp.get('p');
  const set = useCallback((id: string | null) => {
    const u = new URL(window.location.href);
    if (id) u.searchParams.set('p', id); else u.searchParams.delete('p');
    router.replace(u.pathname + u.search, { scroll: false });
  }, [router]);
  return [open, set];
}

/** Cards on the left; when something is open, one narrow column of cards and a wide detail pane. */
export function Workspace({ open, onClose, list, detail, empty }: { open: boolean; onClose: () => void; list: ReactNode; detail: ReactNode; empty?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);
  return (
    <div className={`wb${open ? ' open' : ''}`}>
      {empty ?? <div className="wb-list">{list}</div>}
      {open && <>
        <div className="pp-back" onClick={onClose} aria-hidden="true" />
        <aside className="wb-detail" aria-label="Details">
          <div className="pp-grip" aria-hidden="true" />
          <button className="pp-x" onClick={onClose} aria-label="Close"><Icon n="x" /></button>
          {detail}
        </aside>
      </>}
    </div>
  );
}

/** Progress ring with the percentage inside. */
export function Donut({ pct, size = 64, tone }: { pct: number; size?: number; tone?: 'ok' | 'warn' | 'bad' }) {
  const v = Math.max(0, Math.min(100, pct)); const r = 26; const c = 2 * Math.PI * r;
  const t = tone ?? (v >= 100 ? 'ok' : v >= 30 ? 'warn' : 'bad');
  return (
    <span className={`donut d-${t}`} style={{ width: size, height: size }} aria-label={`${Math.round(v)} percent`}>
      <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r={r} className="dt" /><circle cx="32" cy="32" r={r} className="dv" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} /></svg>
      <b>{Math.round(v)}<small>%</small></b>
    </span>
  );
}

/** Where a price sits between the hidden floor and the target. */
export function RateGauge({ rate, floor, target }: { rate: number; floor: number; target: number }) {
  const max = Math.max(target * 1.6, rate * 1.1, floor * 2);
  const at = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  const tone = rate < floor ? 'bad' : rate < floor * 1.2 ? 'warn' : rate >= target ? 'ok' : 'mid';
  return (
    <div className={`gauge g-${tone}`}>
      <div className="g-track"><i className="g-zone" style={{ left: 0, width: at(floor) }} /><i className="g-fill" style={{ width: at(rate) }} />
        <span className="g-mark floor" style={{ left: at(floor) }}><em>Floor</em></span>
        <span className="g-mark target" style={{ left: at(target) }}><em>Target</em></span>
        <span className="g-dot" style={{ left: at(rate) }} />
      </div>
    </div>
  );
}

/** One bar split into labelled parts, e.g. where a brand's money goes. */
export function SplitBar({ parts }: { parts: { label: string; value: number; tone: string; text: string }[] }) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0) || 1;
  return (
    <div className="splitbar">
      <div className="sb-bar">{parts.map((p) => p.value > 0 && <i key={p.label} className={`sb-${p.tone}`} style={{ width: `${(p.value / total) * 100}%` }} />)}</div>
      <div className="sb-keys">{parts.map((p) => <span key={p.label}><i className={`sb-${p.tone}`} />{p.label}<b>{p.text}</b></span>)}</div>
    </div>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return <section className="ws-sec"><header><h3>{title}</h3>{aside}</header>{children}</section>;
}

/* ---------------------------------------------------------------- traffic for a task */

export interface TaskStats { clicks: number; totalViews: number; eligibleViews: number; byDay: { day: string; clicks: number; eligible: number }[]; reasons: Record<string, number> }
const WHY: [string, string, string][] = [['eligible', 'Counted', 'ok'], ['duplicate', 'Same person again', 'dup'], ['bot', 'Automated', 'bot'], ['geo', 'Other countries', 'geo'], ['target_met', 'After the target', 'late'], ['closed', 'After the deadline', 'late']];

/** Daily chart, where every visit went, and a warning when most views arrived on one day. */
export function Traffic({ taskId }: { taskId: string }) {
  const s = useApi<TaskStats>(`/admin/tasks/${taskId}/stats`);
  if (!s.data) return <div className="ws-box" style={{ minHeight: 120, display: 'grid', placeItems: 'center' }}><span className="spin" /></div>;
  const d = s.data;
  const peak = d.byDay.length > 0 && d.eligibleViews > 50 && Math.max(...d.byDay.map((x) => x.eligible)) > 0.6 * d.eligibleViews;
  const total = Object.values(d.reasons).reduce((a, b) => a + b, 0);
  const counted = d.reasons.eligible ?? 0;
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="ws-box">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}><b>{total ? Math.round((counted / total) * 100) : 0}% of visits counted</b><small className="mut">{num(total)} visits, {num(d.clicks)} clicks</small></div>
        <SplitBar parts={WHY.filter(([k]) => d.reasons[k]).map(([k, l, t]) => ({ label: l, value: d.reasons[k] ?? 0, tone: t, text: num(d.reasons[k] ?? 0) }))} />
      </div>
      {peak && <div className="warnline"><Icon n="flag" />More than 60% of counted views came in on one day. Look closer before approving.</div>}
      <div className="ws-box"><BarChart data={d.byDay.map((x) => ({ label: x.day, a: x.clicks, b: x.eligible }))} /></div>
    </div>
  );
}
