'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { inr, num } from '@/lib/format';
import { ArtImg, Avatar, Icon, Loading, Skeleton } from '@/components/ui';
import { describeAction } from '@/components/adminbits';
import { formatSetting, settingName as sName } from '@/components/settingsMeta';

interface Item {
  id: number; action: string; entity: string; entityId: string | null; reason: string | null; before: unknown; after: unknown; at: string;
  actor: string | null; actorId: string | null; actorRole: string | null; actorAvatarUrl: string | null;
  target: string | null; targetUserId: string | null; targetRole: 'creator' | 'brand' | null; targetAvatarUrl: string | null;
}
interface Feed { items: Item[]; nextBefore: number | null; counts: Record<string, number>; days: { d: string; n: number; admin: number }[] }

const AREAS = [
  { k: '', label: 'Everything', icon: 'list' },
  { k: 'people', label: 'People', icon: 'users' },
  { k: 'campaigns', label: 'Campaigns', icon: 'megaphone' },
  { k: 'work', label: 'Tasks and claims', icon: 'tasks' },
  { k: 'payouts', label: 'Payouts', icon: 'bank' },
  { k: 'money', label: 'Payments', icon: 'wallet' },
  { k: 'settings', label: 'Settings', icon: 'gear' },
  { k: 'security', label: 'Security', icon: 'shield' },
] as const;
const WHO = [{ k: '', label: 'Anyone' }, { k: 'admin', label: 'Admins' }, { k: 'creator', label: 'Creators' }, { k: 'brand', label: 'Brands' }, { k: 'system', label: 'System' }];
const RANGE = [{ k: '', label: 'Any time' }, { k: '1', label: 'Today' }, { k: '7', label: '7 days' }, { k: '30', label: '30 days' }];

const areaOf = (a: string) =>
  a.startsWith('user.') || ['creator.profile_strength', 'profile.update', 'payout_details.update'].includes(a) ? 'people'
    : a.startsWith('campaign.') ? 'campaigns' : a.startsWith('task.') || a.startsWith('claim.') ? 'work'
      : a.startsWith('redemption.') || a === 'payout.export' ? 'payouts' : a.startsWith('payment.') ? 'money'
        : a.startsWith('setting.') || a.startsWith('plan.') || a.startsWith('topup.') ? 'settings' : 'security';

const istDay = (d: Date) => new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10);
const dayLabel = (k: string) => {
  const today = istDay(new Date()), yest = istDay(new Date(Date.now() - 86400000));
  if (k === today) return 'Today';
  if (k === yest) return 'Yesterday';
  return new Date(`${k}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
};
const clock = (at: string) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const full = (at: string) => new Date(at).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Kolkata' });

/* ---------- Turning stored before/after values into rows people can read ---------- */
const KEY: Record<string, string> = {
  name: 'Name', pricePaise: 'Price', validityMonths: 'Length', campaignLimit: 'Campaigns', active: 'Shown to brands', strength: 'Profile strength',
  amountPaise: 'Amount', kind: 'Kind', invoiceNo: 'Invoice', status: 'Status', reason: 'Reason', views: 'Views', viewsTarget: 'Views target',
};
const human = (k: string) => KEY[k] ?? k.replace(/Paise$/, '').replace(/([A-Z])/g, ' $1').replace(/[_.]/g, ' ').replace(/^./, (c) => c.toUpperCase()).trim();
const fmt = (k: string, v: unknown): string => {
  if (v === null || v === undefined || v === '') return k === 'campaignLimit' ? 'No limit' : '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (/paise$/i.test(k) && typeof v === 'number') return inr(v);
  if (k === 'validityMonths') return `${v} months`;
  if (k === 'strength') return `${v} / 100`;
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  return typeof v === 'number' ? num(v) : String(v);
};
const SKIP = new Set(['id']);
function changes(i: Item): { label: string; before?: string; after: string }[] {
  if (i.action === 'setting.update' && i.entityId) return [{ label: sName(i.entityId), before: formatSetting(i.entityId, i.before), after: formatSetting(i.entityId, i.after) }];
  if (i.action === 'topup.update') return [{ label: 'Quick top-up amounts', before: formatSetting('topup_amounts', i.before), after: formatSetting('topup_amounts', i.after) }];
  const b = (i.before && typeof i.before === 'object' && !Array.isArray(i.before) ? i.before : null) as Record<string, unknown> | null;
  const a = (i.after && typeof i.after === 'object' && !Array.isArray(i.after) ? i.after : null) as Record<string, unknown> | null;
  if (!a && !b) return i.after !== null && i.after !== undefined ? [{ label: 'Value', before: i.before === null || i.before === undefined ? undefined : fmt('', i.before), after: fmt('', i.after) }] : [];
  const keys = [...new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})])].filter((k) => !SKIP.has(k));
  return keys.filter((k) => !b || JSON.stringify(b[k]) !== JSON.stringify(a?.[k]))
    .map((k) => ({ label: human(k), before: b ? fmt(k, b[k]) : undefined, after: fmt(k, a?.[k]) }));
}
const settingName = (i: Item) => (i.action === 'setting.update' && i.entityId ? sName(i.entityId) : i.action === 'topup.update' ? '' : i.target);

export default function AuditPage() {
  return <Suspense fallback={<Loading />}><Audit /></Suspense>;
}

function Audit() {
  const router = useRouter(); const sp = useSearchParams();
  const area = sp.get('area') ?? ''; const who = sp.get('who') ?? ''; const range = sp.get('range') ?? ''; const day = sp.get('day') ?? ''; const open = sp.get('p');
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const seq = useRef(0);

  const setParam = useCallback((patch: Record<string, string | null>) => {
    const u = new URL(window.location.href);
    for (const [k, v] of Object.entries(patch)) { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); }
    router.replace(u.pathname + u.search, { scroll: false });
  }, [router]);
  useEffect(() => { const t = setTimeout(() => { if ((sp.get('q') ?? '') !== q) setParam({ q: q.trim() || null, p: null }); }, 300); return () => clearTimeout(t); }, [q, sp, setParam]);

  const query = useMemo(() => {
    const u = new URLSearchParams();
    if (area) u.set('area', area); if (who) u.set('who', who); const qq = sp.get('q'); if (qq) u.set('q', qq);
    if (day) { u.set('from', day); u.set('to', day); }
    else if (range) { u.set('from', istDay(new Date(Date.now() - (Number(range) - 1) * 86400000))); }
    return u.toString();
  }, [area, who, range, day, sp]);

  useEffect(() => {
    const mine = ++seq.current;
    setError(null);
    api<Feed>(`/admin/audit/feed?${query}`).then((f) => { if (mine === seq.current) setFeed(f); }).catch((e) => { if (mine === seq.current) setError(String((e as Error).message ?? e)); });
  }, [query]);
  const loadMore = async () => {
    if (!feed?.nextBefore) return; setMore(true);
    try { const f = await api<Feed>(`/admin/audit/feed?${query}&before=${feed.nextBefore}`); setFeed({ ...feed, items: [...feed.items, ...f.items], nextBefore: f.nextBefore }); }
    finally { setMore(false); }
  };

  const groups = useMemo(() => {
    const g: [string, Item[]][] = [];
    for (const it of feed?.items ?? []) { const k = istDay(new Date(it.at)); const last = g[g.length - 1]; if (last && last[0] === k) last[1].push(it); else g.push([k, [it]]); }
    return g;
  }, [feed]);
  const sel = feed?.items.find((i) => String(i.id) === open) ?? null;
  const filtered = !!(area || who || range || day || sp.get('q'));
  useEffect(() => {
    if (!sel) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setParam({ p: null });
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [sel, setParam]);

  return (
    <div className="page aux">
      <div className="aux-head">
        <div><h1>Audit log</h1><p>Every decision and change on the platform, who made it and why.</p></div>
        <a className="btn sec sm" href={`/api/admin/audit.csv?${query}`} download><Icon n="download" /> Download CSV</a>
      </div>

      <div className="aux-top">
        <Activity days={feed?.days ?? []} day={day} onDay={(d) => setParam({ day: d === day ? null : d, range: null, p: null })} />
        <div className="aux-filters">
          <label className="aux-search"><Icon n="search" /><input className="in" placeholder="Search names, campaigns or reasons" aria-label="Search the audit log" value={q} onChange={(e) => setQ(e.target.value)} />{q && <button aria-label="Clear search" onClick={() => setQ('')}><Icon n="x" /></button>}</label>
          <div className="seg" role="group" aria-label="Who did it">{WHO.map((w) => <button key={w.k} className={who === w.k ? 'on' : ''} onClick={() => setParam({ who: w.k || null, p: null })}>{w.label}</button>)}</div>
          <div className="seg" role="group" aria-label="When">{RANGE.map((r) => <button key={r.k} className={!day && range === r.k ? 'on' : ''} onClick={() => setParam({ range: r.k || null, day: null, p: null })}>{r.label}</button>)}</div>
        </div>
      </div>

      <div className="aux-areas" role="tablist" aria-label="Area">
        {AREAS.map((a) => {
          const n = feed?.counts[a.k || 'all'];
          return <button key={a.k} role="tab" aria-selected={area === a.k} className={`aa${area === a.k ? ' on' : ''}`} onClick={() => setParam({ area: a.k || null, p: null })}>
            <span className={`aa-ic a-${a.k || 'all'}`}><Icon n={a.icon} /></span><span>{a.label}</span><b>{n === undefined ? '' : num(n)}</b></button>;
        })}
      </div>

      <div className={`aux-grid${sel ? ' open' : ''}`}>
        <div className="aux-list">
          {error && <div className="aux-empty"><b>Could not load the log</b><span>{error}</span></div>}
          {!feed && !error && <Skeleton kind="list" n={8} />}
          {feed && feed.items.length === 0 && (
            <div className="aux-empty"><ArtImg art="no-results" size={150} /><b>{filtered ? 'Nothing matches these filters' : 'Nothing recorded yet'}</b>
              {filtered && <button className="btn sm sec" onClick={() => { setQ(''); router.replace('/admin/audit', { scroll: false }); }}>Clear filters</button>}</div>)}
          {groups.map(([k, items]) => (
            <section key={k} className="aux-day">
              <h2><span>{dayLabel(k)}</span><small>{items.length} {items.length === 1 ? 'entry' : 'entries'}</small></h2>
              <ol>{items.map((i) => <Row key={i.id} i={i} on={String(i.id) === open} onOpen={() => setParam({ p: String(i.id) === open ? null : String(i.id) })} />)}</ol>
            </section>))}
          {feed?.nextBefore && <button className="btn sec aux-more" disabled={more} onClick={loadMore}>{more ? 'Loading' : 'Show older entries'}</button>}
          {feed && feed.items.length > 0 && !feed.nextBefore && <p className="aux-end">That is the start of the log for these filters.</p>}
        </div>
        {sel && <>
          <div className="pp-back" onClick={() => setParam({ p: null })} aria-hidden="true" />
          <aside className="aux-detail" aria-label="Entry details"><div className="pp-grip" aria-hidden="true" />
            <button className="pp-x" onClick={() => setParam({ p: null })} aria-label="Close"><Icon n="x" /></button>
            <Detail i={sel} /></aside>
        </>}
      </div>
    </div>
  );
}

function Activity({ days, day, onDay }: { days: Feed['days']; day: string; onDay: (d: string) => void }) {
  const list = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const k = istDay(new Date(Date.now() - (13 - i) * 86400000)); const f = days.find((x) => x.d === k);
    return { k, n: f?.n ?? 0, admin: f?.admin ?? 0 };
  }), [days]);
  const max = Math.max(1, ...list.map((x) => x.n));
  const total = list.reduce((a, x) => a + x.n, 0);
  return (
    <div className="aux-act isl">
      <div className="aux-act-h"><b>{num(total)}</b><span>entries in the last 14 days</span>
        <span className="aux-key"><i className="ad" />By admins<i className="ot" />By others</span></div>
      <div className="aux-bars" role="group" aria-label="Entries per day. Pick a day to see only that day.">
        {list.map((x, i) => (
          <button key={x.k} className={`${day === x.k ? 'on' : ''}${day && day !== x.k ? ' dim' : ''}`} onClick={() => onDay(x.k)} aria-pressed={day === x.k}
            title={`${dayLabel(x.k)}: ${x.n} ${x.n === 1 ? 'entry' : 'entries'}`} aria-label={`${dayLabel(x.k)}, ${x.n} entries`}>
            <span className="col" style={{ height: `${Math.max(x.n ? 8 : 3, (x.n / max) * 100)}%` }}>
              <span className="adm" style={{ height: x.n ? `${(x.admin / x.n) * 100}%` : 0 }} />
            </span>
            <small>{i === 13 ? 'Today' : i % 2 === 1 ? new Date(`${x.k}T00:00:00Z`).getUTCDate() : ''}</small>
          </button>))}
      </div>
    </div>
  );
}

function Who({ name, role, src, size = 26 }: { name: string | null; role: string | null; src?: string | null; size?: number }) {
  if (!name) return <span className="aux-sys" style={{ width: size, height: size }}><Icon n="gear" /></span>;
  return <Avatar role={(role === 'admin' ? 'admin' : role === 'brand' ? 'brand' : 'creator')} name={name} size={size} src={src ?? null} />;
}

function Row({ i, on, onOpen }: { i: Item; on: boolean; onOpen: () => void }) {
  const x = describeAction(i.action); const ar = areaOf(i.action);
  const ch = i.action === 'setting.update' || i.action === 'topup.update' ? changes(i)[0] : null;
  const neg = /reject|fail|suspend|withdraw/.test(i.action);
  return (
    <li>
      <button className={`aux-row${on ? ' on' : ''}`} onClick={onOpen} aria-expanded={on}>
        <time dateTime={i.at}>{clock(i.at)}</time>
        <span className={`aux-ic a-${ar}${neg ? ' neg' : ''}`}><Icon n={x.icon} /></span>
        <span className="aux-txt">
          <span className="aux-line"><Who name={i.actor} role={i.actorRole} src={i.actorAvatarUrl} size={22} /><b>{i.actor ?? 'System'}</b><span>{x.verb}</span>{settingName(i) && <b className="aux-tg">{settingName(i)}</b>}</span>
          {ch && <span className="aux-diff"><s>{ch.before}</s><Icon n="arrow" /><em>{ch.after}</em></span>}
          {i.reason && <q>{i.reason}</q>}
        </span>
        <Icon n="chev" />
      </button>
    </li>
  );
}

function Detail({ i }: { i: Item }) {
  const x = describeAction(i.action); const ar = areaOf(i.action);
  const rows = changes(i);
  const area = AREAS.find((a) => a.k === ar);
  const link = i.targetUserId && i.targetRole ? `/admin/${i.targetRole === 'brand' ? 'brands' : 'creators'}/${i.targetUserId}`
    : i.entity === 'campaign' && i.entityId ? `/admin/campaigns?p=${i.entityId}` : i.entity === 'task' && i.entityId ? `/admin/tasks?p=${i.entityId}`
      : i.entity === 'claim' && i.entityId ? `/admin/claims?p=${i.entityId}` : i.entity === 'setting' || i.entity === 'plan' ? `/admin/settings` : null;
  const hasBefore = rows.some((r) => r.before !== undefined);
  return (
    <div className="aud">
      <span className={`aud-area a-${ar}`}><Icon n={area?.icon ?? 'list'} />{area?.label}</span>
      <h2><b>{i.actor ?? 'System'}</b> {x.verb}{settingName(i) ? <> <b>{settingName(i)}</b></> : null}</h2>
      <time dateTime={i.at}>{full(i.at)}, India time</time>

      <div className="aud-who">
        <div><small>Done by</small><span><Who name={i.actor} role={i.actorRole} src={i.actorAvatarUrl} size={32} /><span><b>{i.actor ?? 'System'}</b><em>{i.actorRole === 'admin' ? 'Administrator' : i.actorRole ? i.actorRole[0]!.toUpperCase() + i.actorRole.slice(1) : 'Automatic'}</em></span></span></div>
        {i.target && <div><small>About</small><span>{i.targetUserId ? <Who name={i.target} role={i.targetRole} src={i.targetAvatarUrl} size={32} /> : <span className="aux-sys" style={{ width: 32, height: 32 }}><Icon n={x.icon} /></span>}
          <span><b>{i.entity === 'setting' ? settingName(i) || i.target : i.target}</b><em>{i.targetRole ? i.targetRole[0]!.toUpperCase() + i.targetRole.slice(1) : i.entity === 'setting' ? 'Setting' : i.entity[0]!.toUpperCase() + i.entity.slice(1).replace('_', ' ')}</em></span></span></div>}
      </div>

      {i.reason && <blockquote className="aud-why"><small>Reason given</small>{i.reason}</blockquote>}

      {rows.length > 0 && (
        <div className="aud-ch">
          <small>{hasBefore ? 'What changed' : 'Details'}</small>
          <table><thead>{hasBefore && <tr><th /><th>Before</th><th>After</th></tr>}</thead>
            <tbody>{rows.map((r) => <tr key={r.label}><th>{r.label}</th>{hasBefore && <td className="b">{r.before ?? '—'}</td>}<td className="a">{r.after}</td></tr>)}</tbody></table>
        </div>)}

      <div className="aud-foot">
        {link && <Link className="btn sec sm" href={link}>Open {i.targetRole ? 'profile' : i.entity === 'setting' || i.entity === 'plan' ? 'settings' : i.entity}</Link>}
        <span>Entry #{i.id}</span>
      </div>
    </div>
  );
}
