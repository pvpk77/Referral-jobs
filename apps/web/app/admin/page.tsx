'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { compact, inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { ArtImg, Avatar, CountUp, Ico3, Icon, Skeleton, type Icon3D } from '@/components/ui';
import { useMe } from '@/components/Shell';

type Period = 'day' | 'week' | 'month';
interface Metric { current: number; previous: number; series?: number[] }
interface Dash {
  todo: { key: string; count: number; oldestAt: string | null }[];
  attention: { kind: string; severity: 'high' | 'medium'; title: string; detail: string; href: string }[]; attentionTotal: number;
  payoutWindow: { open: boolean; startDay: number; endDay: number; nextDate: string; daysUntil: number; owedPaise: number; approvedPaise: number; approvedCount: number; requestedPaise: number; refundsPaise: number; refundsCount: number; earningPaise: number };
  pulse: { period: Period; labels: string[]; earned: Metric; moneyIn: Metric; views: Metric; visits: Metric; campaigns: Metric; activeCreators: Metric; activeBrands: Metric };
  quality: { total: number; counted: number; repeats: number; bots: number; otherCountries: number; late: number };
  live: { running: number; behind: number; onTrack: number; endingThisWeek: number; waitingForCreator: number; avgProgress: number; soonest: { id: string; title: string; creator: string | null; brand: string | null; done: number; hoursLeft: number; behind: boolean }[] };
  top: { creators: { id: string; name: string; avatarUrl: string | null; views: number; earnedPaise: number }[]; brands: { id: string; name: string; avatarUrl: string | null; spentPaise: number; campaigns: number }[] };
}

const TODO: Record<string, { label: string; href: string; icon: string }> = {
  registrations: { label: 'Registrations', href: '/admin/registrations', icon: 'inbox' },
  campaigns: { label: 'Campaigns to review', href: '/admin/campaigns', icon: 'megaphone' },
  tasks: { label: 'Tasks to assign', href: '/admin/tasks?status=posted', icon: 'tasks' },
  claims: { label: 'Claims to verify', href: '/admin/claims', icon: 'shield' },
  views: { label: 'View counts to check', href: '/admin/tasks?status=reports', icon: 'eye' },
  payouts: { label: 'Payouts to decide', href: '/admin/redemptions', icon: 'wallet' },
  topay: { label: 'Payouts to send', href: '/admin/redemptions?stage=approved', icon: 'bank' },
  tickets: { label: 'Support tickets', href: '/admin/support', icon: 'help' },
};
const GROUP: Record<string, { one: string; many: (n: number) => string; icon: string }> = {
  not_started: { one: 'A creator has not started', many: (n) => `${n} creators have not started`, icon: 'clock' },
  ending_low: { one: 'A task ends soon under the minimum', many: (n) => `${n} tasks end soon under the minimum`, icon: 'flag' },
  behind: { one: 'A task is behind schedule', many: (n) => `${n} tasks are behind schedule`, icon: 'clock' },
  low_quality: { one: 'Low quality traffic on a task', many: (n) => `Low quality traffic on ${n} tasks`, icon: 'shield' },
  spike: { one: 'A campaign had a view spike', many: (n) => `${n} campaigns had view spikes`, icon: 'chart' },
  failed_payout: { one: 'A transfer failed', many: (n) => `${n} transfers failed`, icon: 'bank' },
  low_wallet: { one: 'A brand is low on wallet', many: (n) => `${n} brands are low on wallet`, icon: 'wallet' },
};
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const PERIOD_WORD: Record<Period, string> = { day: 'yesterday', week: 'last week', month: 'last month' };

const istDate = (d: Date | string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', ...o });
const greet = () => { const h = new Date(Date.now() + 5.5 * 3_600_000).getUTCHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
function waited(iso: string | null) {
  if (!iso) return { text: '', tone: '' };
  const h = (Date.now() - new Date(iso).getTime()) / 3_600_000;
  return { text: h < 1 ? 'Just in' : h < 24 ? `Oldest ${Math.floor(h)}h` : `Oldest ${Math.floor(h / 24)}d`, tone: h >= 72 ? 'bad' : h >= 24 ? 'warn' : '' };
}
const label = (l: string, p: Period) => (p === 'day' ? `${l}:00` : istDate(`${l}T12:00:00+05:30`, { day: 'numeric', month: 'short' }));

function Change({ m, period }: { m: Metric; period: Period }) {
  if (!m.previous && !m.current) return <span className="chg flat">No activity yet</span>;
  if (!m.previous) return <span className="chg up">New in this period</span>;
  const ch = ((m.current - m.previous) / m.previous) * 100;
  return <span className={`chg ${ch >= 0 ? 'up' : 'down'}`}>{ch >= 0 ? '▲' : '▼'} {Math.abs(Math.round(ch))}% <em>vs {PERIOD_WORD[period]}</em></span>;
}
function Bars({ data, tone }: { data: number[]; tone: string }) {
  const max = Math.max(1, ...data);
  return <span className={`mbars t-${tone}`} aria-hidden="true">{data.map((v, i) => <i key={i} style={{ height: `${Math.max(4, (v / max) * 100)}%` }} className={i === data.length - 1 ? 'last' : ''} />)}</span>;
}

/** Real views per day (or hour) with all visits behind them. Hover a column to read it. */
function ViewsChart({ labels, views, visits, period }: { labels: string[]; views: number[]; visits: number[]; period: Period }) {
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(760);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => { if (e) setW(Math.max(280, Math.round(e.contentRect.width))); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const H = W < 520 ? 200 : 240, L = 40, B = 26, T = 12;
  const max = Math.max(10, ...visits, ...views);
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); const n = Math.ceil(max / p); return (n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; })();
  const n = views.length; const cw = (W - L) / Math.max(1, n);
  const y = (v: number) => T + (H - T - B) * (1 - v / nice);
  const pts = views.map((v, i) => [L + cw * (i + 0.5), y(v)] as const);
  const smooth = pts.map(([x, yy], i) => {
    if (i === 0) return `M${x},${yy}`;
    const [px, py] = pts[i - 1]!; const mx = (px + x) / 2;
    return `C${mx},${py} ${mx},${yy} ${x},${yy}`;
  }).join(' ');
  const every = Math.ceil(n / Math.max(3, Math.floor(W / 100)));
  const h = hover ?? n - 1;
  return (
    <div className="vchart" ref={box}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Real views, ${num(views.reduce((a, b) => a + b, 0))} in this period`} onMouseLeave={() => setHover(null)}>
        <defs><linearGradient id="vg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: "var(--em-3,#2E7D5B)" }} stopOpacity=".28" /><stop offset="1" stopColor="#2E7D5B" stopOpacity="0" /></linearGradient></defs>
        {[0, .25, .5, .75, 1].map((f) => <g key={f}><line x1={L} x2={W} y1={y(nice * f)} y2={y(nice * f)} className="vgrid" /><text x={L - 8} y={y(nice * f) + 4} className="vax" textAnchor="end">{compact(nice * f)}</text></g>)}
        {visits.map((v, i) => <rect key={i} x={L + cw * i + cw * .22} width={cw * .56} y={y(v)} height={Math.max(0, y(0) - y(v))} rx={3} className={`vbar${i === h ? ' on' : ''}`} style={{ animationDelay: `${i * 35}ms` }} />)}
        <path d={`${smooth} L${pts[n - 1]?.[0] ?? L},${y(0)} L${pts[0]?.[0] ?? L},${y(0)} Z`} fill="url(#vg)" />
        <path d={smooth} className="vline" pathLength={1} />
        {pts[h] && <><line x1={pts[h]![0]} x2={pts[h]![0]} y1={T} y2={y(0)} className="vcur" /><circle cx={pts[h]![0]} cy={pts[h]![1]} r={5} className="vdot" /></>}
        {labels.map((l, i) => (i % every === 0 || i === n - 1) && <text key={i} x={L + cw * (i + 0.5)} y={H - 6} className="vax" textAnchor="middle">{label(l, period)}</text>)}
        {labels.map((_, i) => <rect key={`h${i}`} x={L + cw * i} y={0} width={cw} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />)}
      </svg>
      <div className="vtip" style={{ left: `${Math.min(88, Math.max(12, ((L + cw * (h + 0.5)) / W) * 100))}%` }}><b>{num(views[h] ?? 0)}</b> real views<small>{num(visits[h] ?? 0)} visits, {labels[h] ? label(labels[h]!, period) : ''}</small></div>
    </div>
  );
}

function Ring2({ parts, label: lb, sub }: { parts: { v: number; c: string }[]; label: string; sub: string }) {
  const r = 52, c = 2 * Math.PI * r, total = parts.reduce((a, p) => a + p.v, 0) || 1; let off = 0;
  return (
    <span className="ring2"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r={r} className="r2t" />
      {parts.map((p, i) => { const len = (p.v / total) * c; const el = <circle key={i} cx="60" cy="60" r={r} strokeDasharray={`${Math.max(0, len - 1.5)} ${c}`} strokeDashoffset={-off} className="r2v" style={{ stroke: p.c, animationDelay: `${i * 120}ms` }} />; off += len; return el; })}
    </svg><span><b>{lb}</b><small>{sub}</small></span></span>
  );
}

export default function AdminHome() {
  const [period, setPeriod] = useState<Period>('week');
  const d = useApi<Dash>(`/admin/dashboard?period=${period}`);
  const { me } = useMe();
  const { run, busy } = useAction();
  const x = d.data;
  const todo = x?.todo.filter((t) => t.count > 0) ?? [];
  const waiting = todo.reduce((a, t) => a + t.count, 0);
  const groups = x ? Object.entries(x.attention.reduce<Record<string, Dash['attention']>>((a, it) => { (a[it.kind] ??= []).push(it); return a; }, {})) : [];
  const q = x?.quality; const qPct = q && q.total ? Math.round((q.counted / q.total) * 100) : 0;
  const pw = x?.payoutWindow;
  return (
    <div className="page ovx">
      <section className="ox-strip">
        <div><span className="ox-date">{istDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
          <h1>{greet()}, {me?.displayName?.split(' ')[0] ?? 'there'}</h1></div>
        <div className="ox-strip-r">
          <div className="seg3" role="tablist" aria-label="Period">{([['day', 'Today'], ['week', '7 days'], ['month', '30 days']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={period === k} className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{l}</button>)}</div>
          <button className="btn sec sm" disabled={busy} onClick={() => run(() => api('/admin/jobs/run', { body: {} }), 'Daily checks done').then(d.reload)}><Icon n="gear" />Run daily checks</button>
        </div>
      </section>

      {!x ? <Skeleton kind="dashboard" /> : (
        <div className="ox-grid">
          <div className="ox-main">
            <section className="ox-kpis">
              {([['earned', 'Platform earned', 'em', inr, 'coin'], ['moneyIn', 'Money in from brands', 'blue', inr, 'wallet'], ['views', 'Real views delivered', 'gold', compact, 'eye'], ['campaigns', 'New campaigns', 'violet', num, 'megaphone']] as const).map(([k, l, tone, f, ic]) => {
                const m = x.pulse[k]; return (
                  <div key={k} className={`kpi t-${tone}`}>
                    <Ico3 n={ic as Icon3D} size={34} /><small>{l}</small><b><CountUp value={m.current} format={f} step={f === inr ? 100 : 1} /></b><Change m={m} period={period} /><Bars data={m.series ?? []} tone={tone} />
                  </div>); })}
              <div className="kpi live">
                <Ico3 n="chart" size={34} /><small>Live right now</small><b><CountUp value={x.live.running} /></b>
                <span className="chg flat">Tasks running</span>
                <span className="kpi-mini"><span><i className="ok" />{x.live.onTrack} on track</span><span><i className={x.live.behind ? 'bad' : ''} />{x.live.behind} behind</span><span><i />{x.pulse.activeCreators.current} creators, {x.pulse.activeBrands.current} brands</span></span>
              </div>
            </section>

            <section className="ovc">
              <header><h2>Real views</h2><span className="ox-legend"><span><i className="lv1" />Counted views</span><span><i className="lv2" />All visits</span></span></header>
              <ViewsChart labels={x.pulse.labels} views={x.pulse.views.series ?? []} visits={x.pulse.visits.series ?? []} period={period} />
            </section>

            <section className="ovc">
              <header><h2>Live campaigns</h2><span className="mut" style={{ fontSize: 13 }}>{x.live.endingThisWeek} ending this week, {x.live.waitingForCreator} waiting for a creator</span><Link href="/admin/tasks" className="ov-link">All tasks</Link></header>
              {x.live.soonest.length === 0 ? <p className="nil">No campaign is running.</p> : (
                <div className="lvt">{x.live.soonest.map((t) => (
                  <Link key={t.id} href={`/admin/tasks?p=${t.id}`} className="lvr">
                    <span className="lvr-t"><b>{t.title}</b><small>{t.brand}{t.creator ? `, with ${t.creator}` : ''}</small></span>
                    <span className="lvr-p"><span className={`lv-bar${t.behind ? ' bad' : ''}`}><i style={{ width: `${Math.round(t.done * 100)}%` }} /></span><b>{Math.round(t.done * 100)}%</b></span>
                    <span className={`lvr-d${t.hoursLeft < 48 ? ' soon' : ''}`}>{t.hoursLeft < 24 ? `${Math.max(1, Math.round(t.hoursLeft))}h left` : `${Math.round(t.hoursLeft / 24)} days left`}</span>
                    {t.behind ? <span className="badge bad">Behind</span> : <span className="badge ok">On track</span>}
                  </Link>))}</div>)}
            </section>

            <div className="ox-two">
              <section className="ovc">
                <header><h2>Traffic quality</h2></header>
                {q && q.total === 0 ? <p className="nil">No visits in this period.</p> : q && (
                  <div className="ovqual">
                    <Ring2 label={`${qPct}%`} sub="counted" parts={[{ v: q.counted, c: 'var(--em-3,#2E7D5B)' }, { v: q.repeats, c: '#E6A12B' }, { v: q.bots, c: '#E07A6A' }, { v: q.otherCountries, c: '#6C8CF5' }, { v: q.late, c: 'var(--late,#B8C9C1)' }]} />
                    <ul className="ovqk">{([['Counted', q.counted, 'var(--em-3,#2E7D5B)'], ['Same person again', q.repeats, '#E6A12B'], ['Automated', q.bots, '#E07A6A'], ['Other countries', q.otherCountries, '#6C8CF5'], ['After target or deadline', q.late, 'var(--late,#B8C9C1)']] as const).map(([l, v, c]) => <li key={l}><i style={{ background: c }} />{l}<b>{num(v)}</b></li>)}</ul>
                  </div>)}
              </section>
              <section className="ovc">
                <header><h2>Top this month</h2></header>
                <div className="tops">
                  <div><small className="mut">Creators by real views</small>
                    {x.top.creators.length === 0 ? <p className="nil">No views yet.</p> : x.top.creators.map((c, i) => (
                      <Link key={c.id} href={`/admin/creators?p=${c.id}`} className="ovtp"><span className={`tp-r r${i + 1}`}>{i + 1}</span><Avatar role="creator" name={c.name} size={30} src={c.avatarUrl} /><span className="tp-t"><b>{c.name}</b><small>{inr(c.earnedPaise)} earned</small></span><b className="tp-v">{compact(c.views)}</b></Link>))}</div>
                  <div><small className="mut">Brands by spend</small>
                    {x.top.brands.length === 0 ? <p className="nil">No spend yet.</p> : x.top.brands.map((b, i) => (
                      <Link key={b.id} href={`/admin/brands?p=${b.id}`} className="ovtp"><span className={`tp-r r${i + 1}`}>{i + 1}</span><Avatar role="brand" name={b.name} size={30} src={b.avatarUrl} /><span className="tp-t"><b>{b.name}</b><small>{b.campaigns} {b.campaigns === 1 ? 'campaign' : 'campaigns'}</small></span><b className="tp-v">{inr(b.spentPaise)}</b></Link>))}</div>
                </div>
              </section>
            </div>
          </div>

          <aside className="ox-side">
            <section className="ovc">
              <header><h2>Your to-do</h2>{waiting > 0 && <span className="ov-count">{waiting}</span>}</header>
              {todo.length === 0 ? <div className="ov-clear"><span className="ic"><Icon n="check" /></span><div><b>All clear</b><small>Nothing waits for a decision.</small></div></div> : (
                <div className="sdo">{todo.map((t) => { const m = TODO[t.key]!; const w = waited(t.oldestAt); return (
                  <Link key={t.key} href={m.href} className="sd">
                    <span className="sd-ic"><Icon n={m.icon} /></span>
                    <span className="sd-l"><b>{m.label}</b>{w.text && <small className={w.tone}>{w.text}</small>}</span>
                    <span className="sd-n">{t.count}</span>
                  </Link>); })}</div>)}
            </section>

            <section className="ovc">
              <header><h2>Needs attention</h2>{x.attentionTotal > 0 && <span className="ov-count warn">{x.attentionTotal}</span>}</header>
              {groups.length === 0 ? <div className="ov-clear"><ArtImg art="claim-approved" size={64} /><div><b>Nothing looks wrong</b><small>Tasks are on pace and traffic looks real.</small></div></div> : (
                <div className="sgr">{groups.map(([kind, items]) => { const g = GROUP[kind]; const high = items.some((i) => i.severity === 'high'); return (
                  <div key={kind} className={`sg${high ? ' high' : ''}`}>
                    <span className="sg-ic"><Icon n={g?.icon ?? 'flag'} /></span>
                    <div className="sg-b"><b>{items.length === 1 ? g?.one ?? items[0]!.title : g?.many(items.length) ?? items[0]!.title}</b>
                      {items.slice(0, 2).map((it, i) => <Link key={i} href={it.href} className="sg-i">{it.detail}</Link>)}{items.length > 2 && <span className="sg-more">and {items.length - 2} more</span>}</div>
                  </div>); })}</div>)}
            </section>

            {pw && (
              <section className={`ovc ox-pay${pw.open ? ' open' : ''}`}>
                <div className="ow-top">
                  <span className="ow-cal"><small>{istDate(pw.nextDate, { month: 'short' })}</small><b>{pw.open ? new Date(Date.now() + 5.5 * 3_600_000).getUTCDate() : pw.startDay}</b></span>
                  <div><b>{pw.open ? 'Payout window is open' : pw.daysUntil === 1 ? 'Payouts open tomorrow' : `Payouts open in ${pw.daysUntil} days`}</b><small>{ord(pw.startDay)} and {ord(pw.endDay)} of every month</small></div>
                </div>
                <div className="ox-payrows">
                  <div><span>Owed to creators</span><b>{inr(pw.owedPaise)}</b></div>
                  <div><span>Approved, not sent</span><b>{inr(pw.approvedPaise)}</b></div>
                  <div><span>Brand refunds asked</span><b>{inr(pw.refundsPaise)}</b></div>
                  <div className="mutrow"><span>Still being earned</span><b>{inr(pw.earningPaise)}</b></div>
                </div>
                <Link href="/admin/redemptions" className="btn sec sm" style={{ justifyContent: 'center' }}>Open payouts</Link>
              </section>)}
          </aside>
        </div>)}
    </div>
  );
}
