'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { compact, inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Avatar, Icon } from '@/components/ui';
import { useMe } from '@/components/Shell';

type Period = 'day' | 'week' | 'month';
interface Metric { current: number; previous: number; series?: number[] }
interface Dash {
  todo: { key: string; count: number; oldestAt: string | null }[];
  attention: { kind: string; severity: 'high' | 'medium'; title: string; detail: string; href: string }[]; attentionTotal: number;
  payoutWindow: { open: boolean; startDay: number; endDay: number; nextDate: string; daysUntil: number; owedPaise: number; approvedPaise: number; approvedCount: number; requestedPaise: number; refundsPaise: number; refundsCount: number; earningPaise: number };
  pulse: { period: Period; earned: Metric; moneyIn: Metric; views: Metric; campaigns: Metric; activeCreators: Metric; activeBrands: Metric };
  quality: { total: number; counted: number; repeats: number; bots: number; otherCountries: number; late: number };
  live: { running: number; behind: number; onTrack: number; endingThisWeek: number; waitingForCreator: number; avgProgress: number; soonest: { id: string; title: string; creator: string | null; brand: string | null; done: number; hoursLeft: number; behind: boolean }[] };
  top: { creators: { id: string; name: string; avatarUrl: string | null; views: number; earnedPaise: number }[]; brands: { id: string; name: string; avatarUrl: string | null; spentPaise: number; campaigns: number }[] };
}

const TODO: Record<string, { label: string; href: string; icon: string }> = {
  registrations: { label: 'Registrations to verify', href: '/admin/registrations', icon: 'inbox' },
  campaigns: { label: 'Campaigns to review', href: '/admin/campaigns', icon: 'megaphone' },
  tasks: { label: 'Tasks to assign', href: '/admin/tasks?status=posted', icon: 'tasks' },
  claims: { label: 'Claims to verify', href: '/admin/claims', icon: 'shield' },
  payouts: { label: 'Payout requests to decide', href: '/admin/redemptions', icon: 'wallet' },
  topay: { label: 'Approved payouts to send', href: '/admin/redemptions?stage=approved', icon: 'bank' },
  tickets: { label: 'Support tickets', href: '/admin/support', icon: 'help' },
};
const ATT_ICON: Record<string, string> = { behind: 'clock', not_started: 'clock', ending_low: 'flag', spike: 'chart', low_quality: 'shield', failed_payout: 'bank', low_wallet: 'wallet' };
const PERIOD_WORD: Record<Period, string> = { day: 'yesterday', week: 'last week', month: 'last month' };

function waited(iso: string | null) {
  if (!iso) return { text: '', tone: '' };
  const h = (Date.now() - new Date(iso).getTime()) / 3_600_000;
  const text = h < 1 ? 'just in' : h < 24 ? `oldest ${Math.floor(h)}h` : `oldest ${Math.floor(h / 24)}d`;
  return { text, tone: h >= 72 ? 'bad' : h >= 24 ? 'warn' : '' };
}
const greet = () => { const h = new Date(Date.now() + 5.5 * 3_600_000).getUTCHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const istDate = (d: Date | string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', ...o });

function Spark({ data, tone = 'em' }: { data: number[]; tone?: 'em' | 'gold' | 'blue' | 'violet' }) {
  if (!data.length) return null;
  const w = 200, h = 44, max = Math.max(1, ...data);
  const pts = data.map((v, i) => [(i / Math.max(1, data.length - 1)) * w, h - 4 - (v / max) * (h - 8)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg className={`ovspark s-${tone}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path className="sa" d={`${line} L${w},${h} L0,${h} Z`} /><path className="sl" d={line} />
    </svg>
  );
}

function Delta({ m, period }: { m: Metric; period: Period }) {
  if (!m.previous && !m.current) return <span className="ovdelta flat">No activity</span>;
  if (!m.previous) return <span className="ovdelta up">New this {period === 'day' ? 'day' : period}</span>;
  const ch = ((m.current - m.previous) / m.previous) * 100;
  return <span className={`ovdelta ${ch >= 0 ? 'up' : 'down'}`}>{ch >= 0 ? '▲' : '▼'} {Math.abs(Math.round(ch))}% vs {PERIOD_WORD[period]}</span>;
}

function Ring2({ parts, size = 132, label, sub }: { parts: { v: number; c: string }[]; size?: number; label: string; sub: string }) {
  const r = 52, c = 2 * Math.PI * r, total = parts.reduce((a, p) => a + p.v, 0) || 1;
  let off = 0;
  return (
    <span className="ring2" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r={r} className="r2t" />
        {parts.map((p, i) => { const len = (p.v / total) * c; const el = <circle key={i} cx="60" cy="60" r={r} stroke={p.c} strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-off} className="r2v" />; off += len; return el; })}
      </svg>
      <span><b>{label}</b><small>{sub}</small></span>
    </span>
  );
}

export default function AdminHome() {
  const [period, setPeriod] = useState<Period>('week');
  const d = useApi<Dash>(`/admin/dashboard?period=${period}`);
  const { me } = useMe();
  const { run, busy } = useAction();
  const x = d.data;
  const todo = x?.todo.filter((t) => t.count > 0) ?? [];
  const clear = x?.todo.filter((t) => t.count === 0) ?? [];
  const waiting = todo.reduce((a, t) => a + t.count, 0);
  const pw = x?.payoutWindow;
  const q = x?.quality;
  const qPct = q && q.total ? Math.round((q.counted / q.total) * 100) : 0;
  return (
    <div className="page ovp">
      <section className="ov-hero">
        <div className="ov-hi">
          <span className="ov-date">{istDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <h1>{greet()}, {me?.displayName?.split(' ')[0] ?? 'there'}</h1>
          <p>{!x ? 'Loading your day…' : waiting === 0 && x.attentionTotal === 0 ? 'Everything is in order. Nothing is waiting for you.'
            : <>{waiting > 0 && <><b>{waiting} {waiting === 1 ? 'decision is' : 'decisions are'}</b> waiting</>}{waiting > 0 && x.attentionTotal > 0 && ' and '}{x.attentionTotal > 0 && <><b>{x.attentionTotal} {x.attentionTotal === 1 ? 'thing needs' : 'things need'}</b> a look</>}.</>}</p>
          <div className="ov-hact">
            {todo[0] && <Link className="btn gold" href={TODO[todo[0].key]!.href}>Start with {TODO[todo[0].key]!.label.toLowerCase()}</Link>}
            <button className="btn glass" disabled={busy} onClick={() => run(() => api('/admin/jobs/run', { body: {} }), 'Daily checks done').then(d.reload)}><Icon n="gear" />Run daily checks</button>
          </div>
        </div>
        {pw && (
          <div className={`ov-win${pw.open ? ' open' : ''}`}>
            <div className="ow-top">
              <span className="ow-cal"><small>{istDate(pw.nextDate, { month: 'short' })}</small><b>{pw.open ? new Date(Date.now() + 5.5 * 3_600_000).getUTCDate() : pw.startDay}</b></span>
              <div><b>{pw.open ? 'Payout window is open' : pw.daysUntil === 1 ? 'Payouts open tomorrow' : `Payouts open in ${pw.daysUntil} days`}</b>
                <small>{pw.open ? `Until the ${pw.endDay}th. Requests are coming in.` : `${istDate(pw.nextDate, { weekday: 'long', day: 'numeric', month: 'short' })}, ${pw.startDay}th to ${pw.endDay}th`}</small></div>
            </div>
            <div className="ow-figs">
              <div><b>{inr(pw.owedPaise)}</b><small>Owed to creators</small></div>
              <div><b>{inr(pw.approvedPaise)}</b><small>Approved, not sent</small></div>
              <div><b>{inr(pw.refundsPaise)}</b><small>Brand refunds asked</small></div>
            </div>
            <small className="ow-note">Plus {inr(pw.earningPaise)} creators can still earn on running tasks.</small>
          </div>)}
      </section>

      {!x ? <div className="ov-load"><span className="spin" /></div> : <>
        <div className="ov-row r-57">
          <section className="ovc">
            <header><h2>Your to-do</h2>{waiting > 0 && <span className="ov-count">{waiting}</span>}</header>
            {todo.length === 0 ? <div className="ov-clear"><span className="ic"><Icon n="check" /></span><div><b>All clear</b><small>Nothing is waiting for a decision.</small></div></div> : (
              <div className="todo">{todo.map((t) => { const m = TODO[t.key]!; const w = waited(t.oldestAt); return (
                <Link key={t.key} href={m.href} className="ovtd">
                  <span className="td-ic"><Icon n={m.icon} /></span>
                  <span className="td-l"><b>{m.label}</b>{w.text && <small className={w.tone}>{w.text}</small>}</span>
                  <span className="td-n">{t.count}</span><Icon n="chev" />
                </Link>); })}</div>)}
            {todo.length > 0 && clear.length > 0 && <p className="ov-also"><Icon n="check" />No {clear.map((t) => TODO[t.key]!.label.toLowerCase()).join(', ')}.</p>}
          </section>
          <section className="ovc">
            <header><h2>Needs attention</h2>{x.attentionTotal > 0 && <span className="ov-count warn">{x.attentionTotal}</span>}</header>
            {x.attention.length === 0 ? <div className="ov-clear"><span className="ic"><Icon n="shield" /></span><div><b>Nothing looks wrong</b><small>Tasks are on pace, traffic looks real and transfers went through.</small></div></div> : (
              <div className="att">{x.attention.map((a, i) => (
                <Link key={i} href={a.href} className={`ovat sev-${a.severity}`}>
                  <span className="at-ic"><Icon n={ATT_ICON[a.kind] ?? 'flag'} /></span>
                  <span className="at-t"><b>{a.title}</b><small>{a.detail}</small></span><Icon n="chev" />
                </Link>))}</div>)}
          </section>
        </div>

        <section className="ovc pulse">
          <header><h2>Business pulse</h2>
            <div className="seg3" role="tablist" aria-label="Period">{([['day', 'Today'], ['week', '7 days'], ['month', '30 days']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={period === k} className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{l}</button>)}</div>
          </header>
          <div className="pl-grid">
            {([['earned', 'Platform earned', 'em', (v: number) => inr(v)], ['moneyIn', 'Money in from brands', 'blue', (v: number) => inr(v)], ['views', 'Real views delivered', 'gold', (v: number) => compact(v)], ['campaigns', 'New campaigns', 'violet', (v: number) => num(v)]] as const).map(([k, l, tone, f]) => {
              const m = x.pulse[k]; return (
                <div key={k} className="ovpl">
                  <small>{l}</small><b>{f(m.current)}</b><Delta m={m} period={period} />
                  <Spark data={m.series ?? []} tone={tone} />
                </div>); })}
          </div>
          <div className="pl-foot"><span><b>{x.pulse.activeCreators.current}</b> creators and <b>{x.pulse.activeBrands.current}</b> brands had real views in this period</span><span className="mut">Earned is your share of approved claims: brand charge minus creator reward.</span></div>
        </section>

        <div className="ov-row r-333">
          <section className="ovc">
            <header><h2>Traffic quality</h2><small className="mut">{period === 'day' ? 'Last 24 hours' : period === 'week' ? 'Last 7 days' : 'Last 30 days'}</small></header>
            {q && q.total === 0 ? <p className="nil">No visits in this period.</p> : q && (
              <div className="ovqual">
                <Ring2 label={`${qPct}%`} sub="counted" parts={[{ v: q.counted, c: '#2E7D5B' }, { v: q.repeats, c: '#E6A12B' }, { v: q.bots, c: '#E07A6A' }, { v: q.otherCountries, c: '#6C8CF5' }, { v: q.late, c: '#B8C9C1' }]} />
                <ul className="ovqk">
                  {([['Counted', q.counted, '#2E7D5B'], ['Same person again', q.repeats, '#E6A12B'], ['Automated', q.bots, '#E07A6A'], ['Other countries', q.otherCountries, '#6C8CF5'], ['After target or deadline', q.late, '#B8C9C1']] as const).map(([l, v, c]) => (
                    <li key={l}><i style={{ background: c }} />{l}<b>{num(v)}</b></li>))}
                </ul>
              </div>)}
          </section>
          <section className="ovc">
            <header><h2>Live campaigns</h2><Link href="/admin/tasks" className="ov-link">All tasks</Link></header>
            <div className="lv-figs">
              <div><b>{x.live.running}</b><small>Running</small></div>
              <div className="ok"><b>{x.live.onTrack}</b><small>On track</small></div>
              <div className={x.live.behind ? 'bad' : ''}><b>{x.live.behind}</b><small>Behind</small></div>
              <div><b>{x.live.waitingForCreator}</b><small>No creator</small></div>
            </div>
            {x.live.soonest.length === 0 ? <p className="nil">No campaign is running.</p> : (
              <div className="lv-list"><small className="mut">Ending soonest</small>{x.live.soonest.map((t) => (
                <Link key={t.id} href={`/admin/tasks?p=${t.id}`} className="ovlv">
                  <span className="lv-t"><b>{t.title}</b><small>{t.creator ?? 'No creator'}, {t.hoursLeft < 24 ? `${Math.max(1, Math.round(t.hoursLeft))}h left` : `${Math.round(t.hoursLeft / 24)}d left`}</small></span>
                  <span className={`lv-bar${t.behind ? ' bad' : ''}`}><i style={{ width: `${Math.round(t.done * 100)}%` }} /></span><span className="lv-p">{Math.round(t.done * 100)}%</span>
                </Link>))}</div>)}
          </section>
          <section className="ovc">
            <header><h2>Top this month</h2></header>
            <div className="ovtop">
              <small className="mut">Creators by real views</small>
              {x.top.creators.length === 0 ? <p className="nil">No views yet this month.</p> : x.top.creators.map((c, i) => (
                <Link key={c.id} href={`/admin/creators?p=${c.id}`} className="ovtp"><span className={`tp-r r${i + 1}`}>{i + 1}</span><Avatar role="creator" name={c.name} size={34} src={c.avatarUrl} /><span className="tp-t"><b>{c.name}</b><small>{inr(c.earnedPaise)} earned</small></span><b className="tp-v">{compact(c.views)}</b></Link>))}
              <small className="mut" style={{ marginTop: 8 }}>Brands by spend</small>
              {x.top.brands.length === 0 ? <p className="nil">No spend yet this month.</p> : x.top.brands.map((b, i) => (
                <Link key={b.id} href={`/admin/brands?p=${b.id}`} className="ovtp"><span className={`tp-r r${i + 1}`}>{i + 1}</span><Avatar role="brand" name={b.name} size={34} src={b.avatarUrl} /><span className="tp-t"><b>{b.name}</b><small>{b.campaigns} {b.campaigns === 1 ? 'campaign' : 'campaigns'}</small></span><b className="tp-v">{inr(b.spentPaise)}</b></Link>))}
            </div>
          </section>
        </div>
      </>}
    </div>
  );
}
