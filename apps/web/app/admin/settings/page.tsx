'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { dateTime, inr, num } from '@/lib/format';
import { useAction, useApi, useToast } from '@/lib/hooks';
import { Async, Icon, PasswordInput } from '@/components/ui';
import { useMe } from '@/components/Shell';
import { SETTING, formatSetting } from '@/components/settingsMeta';

interface Row { key: string; value: number | string | string[]; updatedAt: string; updatedBy: string | null }
interface View {
  settings: Row[]; offers: { title: string; status: string; ratePaise: number }[]; topups: number[];
  invoice: { fy: string; nextSeq: number; issued: number };
  system: { payments: 'live' | 'test' | 'off'; email: 'on' | 'screen' | 'off'; testTools: boolean; lastChecksAt: string | null };
}
interface Plan { id: string; name: string; pricePaise: number; validityMonths: number; campaignLimit: number | null; active: boolean; activeBrands: number; allTime: number }

const SECTIONS = [
  { id: 'pricing', label: 'Pricing', icon: 'tag' },
  { id: 'amounts', label: 'Smallest amounts', icon: 'wallet' },
  { id: 'rules', label: 'Earning rules', icon: 'tasks' },
  { id: 'window', label: 'Payout window', icon: 'clock' },
  { id: 'plans', label: 'Plans', icon: 'layers' },
  { id: 'invoices', label: 'Invoices', icon: 'receipt' },
  { id: 'system', label: 'System', icon: 'gear' },
  { id: 'account', label: 'Your account', icon: 'person' },
] as const;

/* Values are edited as text and turned back into stored values on save. */
const toText = (k: string, v: Row['value']) => Array.isArray(v) ? v.join(',') : SETTING[k]?.kind === 'paise' ? String(Number(v) / 100) : String(v);
const fromText = (k: string, t: string): number | string | string[] => {
  const kind = SETTING[k]?.kind;
  if (kind === 'list') return t.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
  if (kind === 'text') return t.trim();
  if (kind === 'paise') return Math.round(parseFloat(t) * 100);
  return Number(t);
};
const rupees = (t: string | undefined) => { const n = parseFloat(t ?? ''); return Number.isFinite(n) ? n : NaN; };
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/;

export default function Settings() {
  const v = useApi<View>('/admin/settings/view');
  return (
    <div className="page stx">
      <Async state={v} sk="detail">{(d) => <Editor d={d} reload={v.reload} />}</Async>
    </div>
  );
}

function Editor({ d, reload }: { d: View; reload: () => void }) {
  const base = useMemo(() => Object.fromEntries(d.settings.map((r) => [r.key, toText(r.key, r.value)])), [d]);
  const meta = useMemo(() => Object.fromEntries(d.settings.map((r) => [r.key, r])), [d]);
  const baseTop = useMemo(() => d.topups.map((p) => String(p / 100)), [d]);
  const [draft, setDraft] = useState<Record<string, string>>(base);
  const [tops, setTops] = useState<string[]>(baseTop);
  const [why, setWhy] = useState('');
  const [active, setActive] = useState<string>('pricing');
  const { run, busy } = useAction();
  useEffect(() => { setDraft(base); setTops(baseTop); }, [base, baseTop]);

  const set = (k: string) => (t: string) => setDraft((x) => ({ ...x, [k]: t }));
  const dirty = Object.keys(base).filter((k) => (draft[k] ?? '') !== base[k]);
  const topsDirty = tops.join(',') !== baseTop.join(',');
  const changes = dirty.length + (topsDirty ? 1 : 0);

  // Checks that need more than one value; the server checks again on save.
  const r = (k: string) => rupees(draft[k]);
  const errors: Record<string, string> = {};
  for (const k of Object.keys(base)) {
    const s = SETTING[k]; const t = draft[k] ?? '';
    if (!s) continue;
    if (s.kind === 'text' && !t.trim()) errors[k] = 'Cannot be empty';
    else if (s.kind === 'list' && !t.split(',').some((x) => /^[A-Za-z]{2}$/.test(x.trim()))) errors[k] = 'Add at least one country';
    else if (s.kind !== 'text' && s.kind !== 'list' && (!Number.isFinite(Number(t)) || t.trim() === '' || Number(t) < (s.min ?? 0) || (s.max !== undefined && Number(t) > s.max))) errors[k] = s.max !== undefined ? `Use ${s.min ?? 0} to ${s.max}` : `Use ${s.min ?? 0} or more`;
  }
  if (!errors.suggested_paise_per_1000_views && r('suggested_paise_per_1000_views') < r('min_paise_per_1000_views')) errors.suggested_paise_per_1000_views = 'Must be at least the hidden floor';
  if (!errors.settlement_window_end_day && Number(draft.settlement_window_end_day) < Number(draft.settlement_window_start_day)) errors.settlement_window_end_day = 'Must be on or after the opening day';
  if (draft.platform_gstin && !GSTIN.test(draft.platform_gstin.trim().toUpperCase())) errors.platform_gstin = 'Check the 15 characters';
  if (draft.platform_state_code && !/^\d{2}$/.test(draft.platform_state_code.trim())) errors.platform_state_code = 'Two digits, like 29';
  if (draft.invoice_prefix && !/^[A-Za-z0-9]{1,8}$/.test(draft.invoice_prefix.trim())) errors.invoice_prefix = '1 to 8 letters or digits';
  const topNums = tops.map(Number);
  if (topNums.some((x) => !Number.isFinite(x) || x <= 0)) errors.tops = 'Use whole rupee amounts';
  else if (topNums.some((x) => x < r('min_topup_paise'))) errors.tops = `Each amount must be at least ${inr(r('min_topup_paise') * 100)}`;
  const bad = Object.keys(errors).some((k) => k !== 'tops' || topsDirty);

  // Highlight the section in view.
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(`s-${s.id}`)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver((es) => { const on = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (on) setActive(on.target.id.slice(2)); }, { rootMargin: '-90px 0px -60% 0px' });
    els.forEach((e) => io.observe(e)); return () => io.disconnect();
  }, []);
  const go = (id: string) => { document.getElementById(`s-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setActive(id); };

  const save = async () => {
    const ok = await run(async () => {
      if (dirty.length) await api('/admin/settings', { method: 'PUT', body: { changes: Object.fromEntries(dirty.map((k) => [k, fromText(k, draft[k]!)])), reason: why.trim() } });
      if (topsDirty) await api('/admin/topup-amounts', { method: 'PUT', body: { amountsPaise: topNums.map((x) => Math.round(x * 100)), reason: why.trim() } });
    }, changes === 1 ? 'Change saved' : `${changes} changes saved`);
    if (ok) { setWhy(''); reload(); }
  };

  const F = (k: string, extra?: { suffix?: string; wide?: boolean }) => (
    <SettingRow k={k} value={draft[k] ?? ''} was={base[k]} row={meta[k]} error={errors[k]} onChange={set(k)} {...extra} />
  );

  return (
    <>
      <div className="stx-head">
        <div><h1>Settings</h1><p>Rules and prices for the whole platform. Every change is saved to the audit log with your reason.</p></div>
        <Link href="/admin/audit?area=settings" className="btn sec sm"><Icon n="clock" /> Change history</Link>
      </div>
      {['platform_legal_name', 'platform_gstin', 'platform_address'].some((k) => /sample/i.test(base[k] ?? '')) && (
        <button className="stx-flag" onClick={() => go('invoices')}><Icon n="flag" /><span><b>Company details are still sample values.</b> Replace them before real invoices go out.</span><Icon n="chev" /></button>
      )}
      <div className="stx-grid">
        <nav className="stx-nav" aria-label="Settings sections">
          {SECTIONS.map((s) => {
            const n = s.id === 'amounts' ? dirty.filter((k) => SETTING[k]?.section === s.id).length + (topsDirty ? 1 : 0) : dirty.filter((k) => SETTING[k]?.section === s.id).length;
            return <button key={s.id} className={active === s.id ? 'on' : ''} onClick={() => go(s.id)}><Icon n={s.icon} /><span>{s.label}</span>{n > 0 && <i>{n}</i>}</button>;
          })}
        </nav>
        <div className="stx-main">
          <Sec id="pricing" title="Pricing" lead="What brands pay for every 1,000 real views.">
            <PriceScale floor={r('min_paise_per_1000_views')} target={r('suggested_paise_per_1000_views')} offers={d.offers}
              onFloor={(x) => set('min_paise_per_1000_views')(String(x))} onTarget={(x) => set('suggested_paise_per_1000_views')(String(x))} />
            <div className="stx-rows">{F('min_paise_per_1000_views')}{F('suggested_paise_per_1000_views')}</div>
          </Sec>

          <Sec id="amounts" title="Smallest amounts" lead="Requests below these are refused.">
            <div className="stx-rows">{F('min_creator_redemption_paise')}{F('min_brand_refund_paise')}{F('min_topup_paise')}</div>
            <Topups tops={tops} was={baseTop} error={errors.tops} onChange={setTops} />
          </Sec>

          <Sec id="rules" title="Earning rules" lead="How tasks are handed out and when views count.">
            <DeliveryCurve pct={Number(draft.default_min_delivery_pct)} onChange={(x) => set('default_min_delivery_pct')(String(x))} was={Number(base.default_min_delivery_pct)} />
            <div className="stx-rows">{F('max_active_tasks_per_creator')}{F('min_views_target')}</div>
            <Countries value={draft.allowed_countries ?? ''} was={base.allowed_countries ?? ''} error={errors.allowed_countries} onChange={set('allowed_countries')} row={meta.allowed_countries} />
          </Sec>

          <Sec id="window" title="Payout window" lead="Creators and brands can ask for money out only on these days, India time.">
            <WindowCal start={Number(draft.settlement_window_start_day)} end={Number(draft.settlement_window_end_day)}
              onPick={(a, b) => setDraft((x) => ({ ...x, settlement_window_start_day: String(a), settlement_window_end_day: String(b) }))} />
            <div className="stx-rows">{F('settlement_window_start_day')}{F('settlement_window_end_day')}</div>
          </Sec>

          <Sec id="plans" title="Plans" lead="What brands buy. The price becomes wallet credit."><Plans /></Sec>

          <Sec id="invoices" title="Invoices" lead="These details print on every tax invoice.">
            <div className="stx-inv">
              <div className="stx-rows">{F('platform_legal_name', { wide: true })}{F('platform_gstin')}{F('platform_state_code')}{F('platform_address', { wide: true })}{F('invoice_prefix')}{F('gst_rate_pct')}</div>
              <InvoicePreview draft={draft} fy={d.invoice.fy} seq={d.invoice.nextSeq} />
            </div>
            <InvoiceExport issued={d.invoice.issued} />
          </Sec>

          <Sec id="system" title="System" lead="Connections set on the server. They cannot be changed here."><System s={d.system} reload={reload} /></Sec>

          <Sec id="account" title="Your account"><Account /></Sec>
        </div>
      </div>

      <div className={`stx-bar${changes ? ' on' : ''}`} aria-hidden={!changes}>
        <div className="stx-bar-in">
          <span className="stx-bar-n"><b>{changes}</b> unsaved {changes === 1 ? 'change' : 'changes'}</span>
          <input className="in" placeholder="Why are you changing this?" aria-label="Reason for the change" value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} tabIndex={changes ? 0 : -1} />
          <button className="btn sec" tabIndex={changes ? 0 : -1} onClick={() => { setDraft(base); setTops(baseTop); setWhy(''); }}>Discard</button>
          <button className="btn" tabIndex={changes ? 0 : -1} disabled={busy || !why.trim() || bad} onClick={save}>{busy ? 'Saving' : 'Save changes'}</button>
        </div>
      </div>
    </>
  );
}

function Sec({ id, title, lead, children }: { id: string; title: string; lead?: string; children: ReactNode }) {
  return (
    <section id={`s-${id}`} className="stx-sec" aria-labelledby={`h-${id}`}>
      <header><h2 id={`h-${id}`}>{title}</h2>{lead && <p>{lead}</p>}</header>
      {children}
    </section>
  );
}

function SettingRow({ k, value, was, row, error, onChange, wide }: { k: string; value: string; was?: string; row?: Row; error?: string; onChange: (t: string) => void; wide?: boolean }) {
  const s = SETTING[k]; if (!s) return null;
  const changed = was !== undefined && value !== was;
  const kind = s.kind;
  const input = kind === 'text'
    ? (k === 'platform_address' ? <textarea className="in" rows={2} value={value} onChange={(e) => onChange(e.target.value)} aria-label={s.label} /> : <input className="in" value={value} onChange={(e) => onChange(k === 'invoice_prefix' || k === 'platform_gstin' ? e.target.value.toUpperCase() : e.target.value)} aria-label={s.label} maxLength={k === 'platform_gstin' ? 15 : k === 'invoice_prefix' ? 8 : 300} />)
    : <span className={`stx-in${kind === 'paise' ? ' pre' : ''}`}>{kind === 'paise' && <em>₹</em>}<input className="in" inputMode={kind === 'paise' ? 'decimal' : 'numeric'} value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))} aria-label={s.label} />{s.unit && <u>{s.unit}</u>}</span>;
  return (
    <div className={`stx-row${changed ? ' ch' : ''}${error ? ' er' : ''}${wide ? ' wide' : ''}`}>
      <div className="stx-l">
        <label title={row?.updatedBy ? `Last changed by ${row.updatedBy}, ${dateTime(row.updatedAt)}` : undefined}>{s.label}</label>
        {error ? <small className="err">{error}</small> : changed ? <small className="was">Was {formatSetting(k, fromText(k, was!))}</small> : s.hint ? <small>{s.hint}</small> : null}
      </div>
      <div className="stx-v">{input}</div>
    </div>
  );
}

/* ---------- Pricing: a scale of price per 1,000 views with the floor, the target and recent offers ---------- */
function PriceScale({ floor, target, offers, onFloor, onTarget }: { floor: number; target: number; offers: View['offers']; onFloor: (x: number) => void; onTarget: (x: number) => void }) {
  const ok = Number.isFinite(floor) && Number.isFinite(target);
  const rates = offers.map((o) => o.ratePaise / 100);
  // A square-root scale keeps the floor and target easy to drag even when some offers are far higher.
  const max = Math.max(50, Math.ceil((Math.max(ok ? target : 0, ok ? floor : 0, ...rates) * 1.25) / 50) * 50);
  const pct = (x: number) => Math.max(0, Math.min(100, Math.sqrt(Math.max(0, x) / max) * 100));
  const inv = (f: number) => f * f * max;
  const track = useRef<HTMLDivElement>(null);
  const drag = (which: 'f' | 't') => (e: React.PointerEvent) => {
    const el = track.current; if (!el) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const b = el.getBoundingClientRect();
      const x = Math.round(inv(Math.max(0, Math.min(b.width, ev.clientX - b.left)) / b.width) / 5) * 5;
      if (which === 'f') onFloor(Math.max(5, Math.min(x, target))); else onTarget(Math.max(x, floor, 5));
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const key = (which: 'f' | 't') => (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 5 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -5 : 0; if (!d) return; e.preventDefault();
    if (which === 'f') onFloor(Math.max(5, Math.min(floor + d, target))); else onTarget(Math.max(target + d, floor));
  };
  const below = rates.filter((x) => x < floor).length, mid = rates.filter((x) => x >= floor && x < target).length, meet = rates.filter((x) => x >= target).length;
  const nice = (v: number) => v < 50 ? Math.round(v / 5) * 5 : Math.round(v / 25) * 25;
  const ticks = [0, .25, .5, .75, 1].map((f) => nice(inv(f)));
  return (
    <div className="pscale">
      <div className="pscale-top">
        <div><span>Hidden floor</span><b>{ok ? inr(floor * 100) : '—'}</b></div>
        <div><span>Target</span><b>{ok ? inr(target * 100) : '—'}</b></div>
        <div className="pscale-mix" aria-label="Offers in the last 90 days">
          <span><i className="b" />{below} refused</span><span><i className="m" />{mid} under target</span><span><i className="g" />{meet} at target or more</span>
        </div>
      </div>
      <div className="pscale-track" ref={track}>
        {ok && <>
          <span className="z b" style={{ width: `${pct(floor)}%` }} />
          <span className="z m" style={{ left: `${pct(floor)}%`, width: `${pct(target) - pct(floor)}%` }} />
          <span className="z g" style={{ left: `${pct(target)}%`, right: 0 }} />
        </>}
        {offers.map((o, i) => <span key={i} className={`dot ${o.ratePaise / 100 < floor ? 'b' : o.ratePaise / 100 < target ? 'm' : 'g'}`} style={{ left: `${pct(o.ratePaise / 100)}%`, top: `${18 + ((i * 37) % 5) * 7}px` }} title={`${o.title}: ${inr(o.ratePaise)} per 1,000 views`} />)}
        {ok && <>
          <button className="hdl f" style={{ left: `${pct(floor)}%` }} onPointerDown={drag('f')} onKeyDown={key('f')} role="slider" aria-label="Hidden floor" aria-valuemin={5} aria-valuemax={target} aria-valuenow={floor}><span>Floor</span></button>
          <button className="hdl t" style={{ left: `${pct(target)}%` }} onPointerDown={drag('t')} onKeyDown={key('t')} role="slider" aria-label="Target price" aria-valuemin={floor} aria-valuemax={max} aria-valuenow={target}><span>Target</span></button>
        </>}
      </div>
      <div className="pscale-ax">{ticks.map((t, i) => <span key={i} style={{ left: `${i * 25}%` }}>₹{num(t)}</span>)}</div>
      <p className="pscale-note">Each dot is a campaign offer from the last 90 days. Drag the handles or type below.</p>
    </div>
  );
}

/* ---------- Quick top-up amounts ---------- */
function Topups({ tops, was, error, onChange }: { tops: string[]; was: string[]; error?: string; onChange: (t: string[]) => void }) {
  const [add, setAdd] = useState('');
  const changed = tops.join(',') !== was.join(',');
  const put = () => { const n = parseInt(add, 10); if (!n || tops.length >= 6 || tops.includes(String(n))) return; onChange([...tops, String(n)].sort((a, b) => Number(a) - Number(b))); setAdd(''); };
  return (
    <div className={`stx-row stx-tops${changed ? ' ch' : ''}${error ? ' er' : ''}`}>
      <div className="stx-l"><label>Quick top-up amounts</label>{error ? <small className="err">{error}</small> : <small>Buttons brands tap when adding money. Up to 6.</small>}</div>
      <div className="stx-v chips">
        {tops.map((t) => <span key={t} className="amt">{inr(Number(t) * 100)}<button aria-label={`Remove ${inr(Number(t) * 100)}`} onClick={() => onChange(tops.filter((x) => x !== t))}><Icon n="x" /></button></span>)}
        {tops.length < 6 && <span className="amt add"><em>₹</em><input inputMode="numeric" placeholder="Add" aria-label="Add an amount in rupees" value={add} onChange={(e) => setAdd(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') put(); }} /><button aria-label="Add amount" onClick={put} disabled={!add}><Icon n="plus" /></button></span>}
      </div>
    </div>
  );
}

/* ---------- Minimum delivery: what a creator earns at each level of delivery ---------- */
function DeliveryCurve({ pct, was, onChange }: { pct: number; was: number; onChange: (x: number) => void }) {
  const p = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(520);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => { if (e) setW(Math.max(240, Math.round(e.contentRect.width))); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const H = W < 420 ? 140 : 160, L = 34, B = 24, T = 10, R = 22;
  const x = (v: number) => L + ((W - L - R) * v) / 100, y = (v: number) => T + (H - T - B) * (1 - v / 100);
  return (
    <div className="dcurve">
      <div className="dcurve-l">
        <span className="dcurve-k">Minimum delivery</span>
        <b>{p}%</b>
        <p>A creator who gets less than {p}% of a task's views earns nothing. Above it, the reward grows with the views.</p>
        <input type="range" min={0} max={100} step={1} value={p} onChange={(e) => onChange(Number(e.target.value))} aria-label="Minimum delivery" />
        {was !== p && <small className="was">Was {was}%</small>}
      </div>
      <div ref={box} className="dcurve-box"><svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="dcurve-svg" role="img" aria-label={`No reward below ${p}% delivery`}>
        {[0, 50, 100].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="g" /><text x={L - 6} y={y(v) + 4} textAnchor="end">{v}%</text></g>)}
        <rect x={x(0)} y={T} width={x(p) - x(0)} height={H - T - B} className="nz" />
        <path d={`M${x(0)},${y(0)} L${x(p)},${y(0)} L${x(p)},${y(p)} L${x(100)},${y(100)} L${x(100)},${y(0)} Z`} className="ar" />
        <path d={`M${x(0)},${y(0)} L${x(p)},${y(0)}`} className="ln0" />
        <path d={`M${x(p)},${y(p)} L${x(100)},${y(100)}`} className="ln" />
        <circle cx={x(p)} cy={y(p)} r={4.5} className="pt" />
        {[0, 25, 50, 75, 100].map((v) => <text key={v} x={x(v)} y={H - 6} textAnchor="middle">{v}%</text>)}
        <text x={x(p / 2)} y={y(0) - 8} textAnchor="middle" className="nzt">{x(p) - x(0) > 70 ? 'No reward' : ''}</text>
      </svg></div>
    </div>
  );
}

/* ---------- Countries whose visits count ---------- */
const COUNTRY: Record<string, string> = { IN: 'India', US: 'United States', GB: 'United Kingdom', AE: 'UAE', SG: 'Singapore', CA: 'Canada', AU: 'Australia', NP: 'Nepal', BD: 'Bangladesh', LK: 'Sri Lanka' };
function Countries({ value, was, error, onChange, row }: { value: string; was: string; error?: string; onChange: (t: string) => void; row?: Row }) {
  const list = value.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
  const [add, setAdd] = useState('');
  const changed = value !== was;
  const put = () => { const c = add.trim().toUpperCase(); if (!/^[A-Z]{2}$/.test(c) || list.includes(c)) return; onChange([...list, c].join(',')); setAdd(''); };
  return (
    <div className={`stx-row stx-tops${changed ? ' ch' : ''}${error ? ' er' : ''}`}>
      <div className="stx-l"><label title={row?.updatedBy ? `Last changed by ${row.updatedBy}, ${dateTime(row.updatedAt)}` : undefined}>Countries whose visits count</label>{error ? <small className="err">{error}</small> : <small>Visits from other countries are recorded but not paid.</small>}</div>
      <div className="stx-v chips">
        {list.map((c) => <span key={c} className="amt cty"><b>{c}</b>{COUNTRY[c] ?? ''}<button aria-label={`Remove ${c}`} onClick={() => onChange(list.filter((x) => x !== c).join(','))}><Icon n="x" /></button></span>)}
        <span className="amt add"><input placeholder="Code" aria-label="Add a 2-letter country code" maxLength={2} value={add} onChange={(e) => setAdd(e.target.value.replace(/[^A-Za-z]/g, '').toUpperCase())} onKeyDown={(e) => { if (e.key === 'Enter') put(); }} /><button aria-label="Add country" onClick={put} disabled={add.length !== 2}><Icon n="plus" /></button></span>
      </div>
    </div>
  );
}

/* ---------- Payout window: pick the days on a month ---------- */
function WindowCal({ start, end, onPick }: { start: number; end: number; onPick: (a: number, b: number) => void }) {
  const [first, setFirst] = useState<number | null>(null);
  const ist = new Date(Date.now() + 330 * 60000);
  const today = ist.getUTCDate(), y = ist.getUTCFullYear(), m = ist.getUTCMonth();
  const lead = new Date(Date.UTC(y, m, 1)).getUTCDay();
  const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const ok = start >= 1 && end >= start && end <= 28;
  const open = ok && today >= start && today <= end;
  const next = ok ? (today <= end ? new Date(Date.UTC(y, m, start)) : new Date(Date.UTC(y, m + 1, start))) : null;
  const pick = (dd: number) => {
    if (first === null) { setFirst(dd); onPick(dd, dd); }
    else { const a = Math.min(first, dd), b = Math.max(first, dd); onPick(a, b); setFirst(null); }
  };
  const month = new Date(Date.UTC(y, m, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <div className="wcal">
      <div className="wcal-side">
        <span className={`wcal-state${open ? ' open' : ''}`}><i />{open ? 'Open now' : 'Closed now'}</span>
        <b>{ok ? (start === end ? `Day ${start}` : `Days ${start} to ${end}`) : 'Pick the days'}</b>
        <p>{ok ? `${end - start + 1} ${end === start ? 'day' : 'days'} each month.` : ''} {next && !open ? `Next opens ${next.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })}.` : open ? `Closes after day ${end}.` : ''}</p>
        <small>{first === null ? 'Tap a day to start, then tap the last day.' : `Now tap the last day (from day ${first}).`}</small>
      </div>
      <div className="wcal-grid" role="grid" aria-label={month}>
        <div className="wcal-m">{month}</div>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w, i) => <span key={i} className="wd">{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: dim }, (_, i) => {
          const dd = i + 1; const inR = ok && dd >= start && dd <= end;
          return <button key={dd} disabled={dd > 28} className={`${inR ? 'in' : ''}${dd === start && inR ? ' s' : ''}${dd === end && inR ? ' e' : ''}${dd === today ? ' td' : ''}${first === dd ? ' pk' : ''}`}
            onClick={() => pick(dd)} aria-pressed={inR} title={dd > 28 ? 'Days 29 to 31 are not in every month' : undefined}>{dd}</button>;
        })}
      </div>
    </div>
  );
}

/* ---------- Plans ---------- */
function Plans() {
  const p = useApi<Plan[]>('/admin/plans');
  const [edit, setEdit] = useState<string | 'new' | null>(null);
  const { run, busy } = useAction();
  const save = async (x: { id?: string; name: string; price: string; months: string; limit: string; active: boolean }) => {
    if (await run(() => api('/admin/plans', { body: { id: x.id, name: x.name.trim(), pricePaise: Math.round(parseFloat(x.price) * 100), validityMonths: Number(x.months), campaignLimit: x.limit ? Number(x.limit) : null, active: x.active } }), 'Plan saved')) { setEdit(null); p.reload(); }
  };
  return (
    <Async state={p} sk="block">{(plans) => (
      <div className="plx">
        {plans.map((x) => edit === x.id
          ? <PlanForm key={x.id} init={{ id: x.id, name: x.name, price: String(x.pricePaise / 100), months: String(x.validityMonths), limit: x.campaignLimit ? String(x.campaignLimit) : '', active: x.active }} busy={busy} onCancel={() => setEdit(null)} onSave={save} />
          : (
            <article key={x.id} className={`plc${x.active ? '' : ' off'}`}>
              <div className="plc-h"><b>{x.name}</b>
                <button className={`tgl${x.active ? ' on' : ''}`} role="switch" aria-checked={x.active} aria-label={`Show ${x.name} to brands`} disabled={busy}
                  onClick={() => save({ id: x.id, name: x.name, price: String(x.pricePaise / 100), months: String(x.validityMonths), limit: x.campaignLimit ? String(x.campaignLimit) : '', active: !x.active })}><i /></button>
              </div>
              <span className="plc-p">{inr(x.pricePaise)}</span>
              <ul>
                <li><Icon n="megaphone" />{x.campaignLimit ? `${x.campaignLimit} campaigns` : 'Unlimited campaigns'}</li>
                <li><Icon n="clock" />{x.validityMonths} {x.validityMonths === 1 ? 'month' : 'months'}</li>
                <li><Icon n="building" />{x.activeBrands} {x.activeBrands === 1 ? 'brand' : 'brands'} on it now{x.allTime > x.activeBrands ? `, ${x.allTime} in all` : ''}</li>
              </ul>
              <div className="plc-f"><span className={x.active ? 'live' : ''}>{x.active ? 'Shown to brands' : 'Hidden from brands'}</span><button className="btn sm sec" onClick={() => setEdit(x.id)}>Edit</button></div>
            </article>))}
        {edit === 'new'
          ? <PlanForm init={{ name: '', price: '', months: '12', limit: '', active: true }} busy={busy} onCancel={() => setEdit(null)} onSave={save} />
          : <button className="plc add" onClick={() => setEdit('new')}><Icon n="plus" /><b>Add a plan</b><small>Name, price, length and campaign limit</small></button>}
      </div>)}
    </Async>
  );
}

function PlanForm({ init, busy, onCancel, onSave }: { init: { id?: string; name: string; price: string; months: string; limit: string; active: boolean }; busy: boolean; onCancel: () => void; onSave: (x: typeof init) => void }) {
  const [f, setF] = useState(init);
  const valid = f.name.trim() && parseFloat(f.price) > 0 && Number(f.months) >= 1 && (!f.limit || Number(f.limit) >= 1);
  return (
    <article className="plc form">
      <label className="pf"><span>Name</span><input className="in" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} autoFocus /></label>
      <label className="pf"><span>Price</span><span className="stx-in pre"><em>₹</em><input className="in" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/[^\d.]/g, '') })} /></span></label>
      <div className="pf2">
        <label className="pf"><span>Months</span><input className="in" inputMode="numeric" value={f.months} onChange={(e) => setF({ ...f, months: e.target.value.replace(/\D/g, '') })} /></label>
        <label className="pf"><span>Campaigns</span><input className="in" inputMode="numeric" placeholder="No limit" value={f.limit} onChange={(e) => setF({ ...f, limit: e.target.value.replace(/\D/g, '') })} /></label>
      </div>
      <div className="plc-f"><button className="btn sm sec" onClick={onCancel}>Cancel</button><button className="btn sm" disabled={busy || !valid} onClick={() => onSave(f)}>{init.id ? 'Save plan' : 'Add plan'}</button></div>
    </article>
  );
}

/* ---------- Invoices ---------- */
function InvoicePreview({ draft, fy, seq }: { draft: Record<string, string>; fy: string; seq: number }) {
  const rate = Number(draft.gst_rate_pct) || 0;
  const total = 499900, taxable = Math.round((total * 100) / (100 + rate)), tax = total - taxable, half = Math.floor(tax / 2);
  const no = `${(draft.invoice_prefix || 'RJ').toUpperCase()}/${fy}/${String(seq).padStart(6, '0')}`;
  return (
    <figure className="ivp" aria-label="Invoice preview">
      <div className="ivp-h"><div><b>Tax invoice</b><small>{no}</small></div><span className="ivp-tag">Preview</span></div>
      <div className="ivp-from">
        <b>{draft.platform_legal_name || 'Company name'}</b>
        <span>{draft.platform_address || 'Address'}</span>
        <span>GSTIN {draft.platform_gstin?.toUpperCase() || '—'}, state {draft.platform_state_code || '—'}</span>
      </div>
      <div className="ivp-line"><span>Growth plan, 12 months</span><span>{inr(taxable)}</span></div>
      <div className="ivp-line s"><span>CGST @ {rate / 2}%</span><span>{inr(half)}</span></div>
      <div className="ivp-line s"><span>SGST @ {rate / 2}%</span><span>{inr(tax - half)}</span></div>
      <div className="ivp-line t"><span>Total</span><span>{inr(total)}</span></div>
      <figcaption>Next invoice number: <b>{no}</b></figcaption>
    </figure>
  );
}

function InvoiceExport({ issued }: { issued: number }) {
  const ist = new Date(Date.now() + 330 * 60000);
  const mk = (d: Date) => d.toISOString().slice(0, 10);
  const [from, setFrom] = useState(mk(new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1))));
  const [to, setTo] = useState(mk(ist));
  return (
    <div className="ivx">
      <div><b>Download invoices</b><small>{num(issued)} issued in the last year. A CSV for your accountant.</small></div>
      <label><span>From</span><input type="date" className="in" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label><span>To</span><input type="date" className="in" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      <a className="btn sec" href={`/api/admin/invoices.csv?from=${from}&to=${to}`} download><Icon n="download" /> Download CSV</a>
    </div>
  );
}

/* ---------- System ---------- */
function System({ s, reload }: { s: View['system']; reload: () => void }) {
  const { run, busy } = useAction();
  const items: { icon: string; title: string; state: 'ok' | 'warn' | 'off'; status: string; note: string; action?: ReactNode }[] = [
    { icon: 'card', title: 'Payments', state: s.payments === 'live' ? 'ok' : s.payments === 'test' ? 'warn' : 'off',
      status: s.payments === 'live' ? 'Razorpay, live' : s.payments === 'test' ? 'Razorpay, test mode' : 'Not connected',
      note: s.payments === 'live' ? 'Brands pay with real money.' : s.payments === 'test' ? 'Payments use Razorpay test keys. No real money moves.' : 'Add the Razorpay keys on the server before launch.' },
    { icon: 'mail', title: 'Email', state: s.email === 'on' ? 'ok' : s.email === 'screen' ? 'warn' : 'off',
      status: s.email === 'on' ? 'Sending' : s.email === 'screen' ? 'Codes shown on screen' : 'Not sending',
      note: s.email === 'on' ? 'Codes and alerts go out by email.' : s.email === 'screen' ? 'Sign-in codes appear on the page. Staging only.' : 'Add the mail server details on the server.' },
    { icon: 'flag', title: 'Test tools', state: s.testTools ? 'warn' : 'ok', status: s.testTools ? 'On' : 'Off',
      note: s.testTools ? 'Admins see buttons that add fake views. Turn off before launch.' : 'Hidden, as they should be on the live site.' },
    { icon: 'clock', title: 'Daily checks', state: s.lastChecksAt ? 'ok' : 'warn', status: s.lastChecksAt ? `Last run ${dateTime(s.lastChecksAt)}` : 'Not run yet',
      note: 'Closes ended tasks, expires plans and sends reminders. Runs every 15 minutes.',
      action: <button className="btn sm sec" disabled={busy} onClick={async () => { if (await run(() => api('/admin/jobs/run', { method: 'POST' }), 'Checks finished')) reload(); }}>Run now</button> },
  ];
  return (
    <div className="sys">{items.map((x) => (
      <div key={x.title} className={`sys-i st-${x.state}`}>
        <span className="sys-ic"><Icon n={x.icon} /></span>
        <div><b>{x.title}</b><span className="sys-s"><i />{x.status}</span><small>{x.note}</small>{x.action}</div>
      </div>))}
    </div>
  );
}

/* ---------- Your account ---------- */
function Account() {
  const { me } = useMe();
  const toast = useToast();
  const { run, busy } = useAction();
  const [cur, setCur] = useState(''); const [nw, setNw] = useState(''); const [rep, setRep] = useState('');
  const mismatch = rep.length > 0 && rep !== nw;
  return (
    <div className="acct">
      <div className="acct-me">
        <span className="acct-av">{(me?.displayName ?? 'A').split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
        <div><b>{me?.displayName}</b><small>{me?.email}</small><span className="acct-role">Administrator</span></div>
      </div>
      <form className="acct-pw" onSubmit={async (e) => {
        e.preventDefault();
        if (nw !== rep) { toast('The new passwords do not match', true); return; }
        if (await run(() => api('/auth/password', { body: { currentPassword: cur, newPassword: nw } }), 'Password changed')) { setCur(''); setNw(''); setRep(''); }
      }}>
        <b>Change password</b>
        <label className="pf"><span>Current password</span><PasswordInput value={cur} onChange={setCur} autoComplete="current-password" /></label>
        <div className="pf2">
          <label className="pf"><span>New password</span><PasswordInput value={nw} onChange={setNw} autoComplete="new-password" minLength={10} /></label>
          <label className="pf"><span>Type it again</span><PasswordInput value={rep} onChange={setRep} autoComplete="new-password" minLength={10} /></label>
        </div>
        {mismatch && <small className="err">The new passwords do not match.</small>}
        <div><button className="btn" disabled={busy || !cur || nw.length < 10 || mismatch}>Change password</button></div>
      </form>
    </div>
  );
}
