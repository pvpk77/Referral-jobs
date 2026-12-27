'use client';
import Link from 'next/link';
import { useState } from 'react';
import { daysLeft, inr, num } from '@/lib/format';
import { guide } from '@/lib/brand';
import { TImg, Avatar, Empty, Icon, Page, Pill, Skeleton, Async } from '@/components/ui';
import { LiveBadge, PaceNote, since, useLive, istDate } from '@/components/live';
import { cap, coverOf } from '@/components/MediaKit';
import type { BrandDash, LiveCampaign } from '../page';

type Filter = 'all' | 'live' | 'ready' | 'done';
const LIVE = ['assigned', 'in_progress'];
const stageOf = (c: LiveCampaign): Exclude<Filter, 'all'> =>
  c.task && LIVE.includes(c.task.status) ? 'live'
    : ['completed', 'rejected', 'cancelled'].includes(c.status) || (c.task && ['expired', 'rejected', 'cancelled'].includes(c.task.status)) ? 'done'
      : c.task && ['target_reached', 'claim_requested', 'approved'].includes(c.task.status) ? 'live' : 'ready';
const LABEL: Record<Filter, string> = { all: 'All', live: 'Running', ready: 'Getting ready', done: 'Finished' };

export default function Campaigns() {
  const d = useLive<BrandDash>('/brand/dashboard');
  const [f, setF] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'new' | 'views' | 'budget'>('new');
  const all = d.data?.campaigns ?? [];
  const count = (k: Filter) => (k === 'all' ? all.length : all.filter((c) => stageOf(c) === k).length);
  const needle = q.trim().toLowerCase();
  const rows = all
    .filter((c) => (f === 'all' || stageOf(c) === f) && (!needle || `${c.title} ${c.category ?? ''} ${c.creator ?? ''}`.toLowerCase().includes(needle)))
    .sort((a, b) => sort === 'views' ? (b.task?.eligibleViews ?? 0) - (a.task?.eligibleViews ?? 0) : sort === 'budget' ? b.budgetPaise - a.budgetPaise : +new Date(b.createdAt) - +new Date(a.createdAt));
  const views = all.reduce((a, c) => a + (c.task?.eligibleViews ?? 0), 0);
  const charged = all.reduce((a, c) => a + (c.result?.chargePaise ?? 0), 0);

  return (
    <Page title="Campaigns" icon="megaphone" tone="brand" actions={<Link className="btn" href="/brand/campaigns/new"><Icon n="plus" />New campaign</Link>}>
      <div className="dxp cl">
        {!d.data ? (d.error ? <Async state={d}>{() => null}</Async> : <Skeleton kind="cards" />) : all.length === 0
          ? <div className="dx-card"><Empty art="empty-campaigns" title="No campaigns yet" hint="Create your first campaign. A verified creator shares it and you pay only for real views." action={<Link className="btn" href="/brand/campaigns/new">Create a campaign</Link>} /></div>
          : <>
            <section className="cl-sum">
              <div><small>Campaigns</small><b>{all.length}</b></div>
              <div><small>Running now</small><b className="g">{count('live')}</b></div>
              <div><small>Real views delivered</small><b>{num(views)}</b></div>
              <div><small>Charged so far</small><b>{inr(charged)}</b></div>
              <LiveBadge at={d.at} now={d.now} stale={d.stale} />
            </section>
            <div className="cl-bar">
              <div className="cl-tabs" role="tablist" aria-label="Show">{(['all', 'live', 'ready', 'done'] as Filter[]).map((k) => (
                <button key={k} role="tab" aria-selected={f === k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{LABEL[k]}<span>{count(k)}</span></button>))}</div>
              <label className="cl-search"><Icon n="search" /><input placeholder="Search campaigns" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search campaigns" /></label>
              <select className="in cl-sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort"><option value="new">Newest first</option><option value="views">Most views</option><option value="budget">Biggest budget</option></select>
            </div>
            {rows.length === 0
              ? <div className="dx-card dx-quiet"><Icon n="search" /><span>No campaigns match. Try another filter or search.</span><button className="btn sec sm" onClick={() => { setF('all'); setQ(''); }}>Show all</button></div>
              : <div className="cl-grid">{rows.map((c) => <Card key={c.id} c={c} now={d.now} />)}</div>}
          </>}
      </div>
    </Page>
  );
}

function Card({ c, now }: { c: LiveCampaign; now: number }) {
  const got = c.task?.eligibleViews ?? 0;
  const pct = Math.min(100, (got * 100) / Math.max(1, c.viewsTarget));
  const stage = stageOf(c);
  const live = !!c.task && LIVE.includes(c.task.status);
  const dl = live && c.task ? daysLeft(c.task.deadlineAt) : null;
  return (
    <Link href={`/brand/campaigns/${c.id}`} className={`cl-card s-${stage}`}>
      <div className="cl-img">
        <TImg src={c.imageUrl || coverOf(c.category ? [c.category] : [])} alt="" loading="lazy" className={c.imageUrl ? '' : 'cov'} style={c.imageUrl ? undefined : { objectPosition: `${[72, 45, 92, 60][c.id.charCodeAt(0) % 4]}% ${[50, 30, 70][c.id.charCodeAt(1) % 3]}%`, transform: `scale(${1.15 + (c.id.charCodeAt(2) % 3) * 0.1})` }} />
        <span className="cl-st"><Pill s={c.status === 'approved' && live ? 'live' : c.status} /></span>
        {live && c.today > 0 && <span className="cl-today"><i />+{num(c.today)} today</span>}
      </div>
      <div className="cl-b">
        <div className="cl-t"><b>{c.title}</b><small>{[c.category && cap(c.category), `created ${istDate(c.createdAt, { day: 'numeric', month: 'short' })}`].filter(Boolean).join(', ')}</small></div>
        {c.task ? <>
          <div className="cl-prog"><div className="cl-bar2"><i style={{ width: `${pct}%` }} className={pct >= 100 ? 'full' : ''} /></div>
            <span><b>{num(got)}</b> of {num(c.viewsTarget)} real views</span></div>
          {live && <PaceNote pace={c.pace} who="brand" />}
        </> : <p className="cl-guide">{guide(c)}</p>}
        <div className="cl-foot">
          {c.creator ? <span className="cl-who"><Avatar role="creator" name={c.creator} size={26} /><span>{c.creator}</span></span> : <span className="cl-who mut"><Icon n={stage === 'done' ? 'check' : 'clock'} />{stage === 'done' ? 'Closed' : 'No creator yet'}</span>}
          <span className="cl-money">{c.result ? <><b>{inr(c.result.chargePaise)}</b><small>charged</small></> : <><b>{inr(c.budgetPaise)}</b><small>{stage === 'done' ? 'released' : 'reserved'}</small></>}</span>
        </div>
        {(dl || c.lastViewAt) && <div className="cl-meta">{dl && <span className={`dx-due d-${dl.tone}`}>{dl.text}</span>}{c.lastViewAt && <span>Last view {since(c.lastViewAt, now)}</span>}</div>}
      </div>
    </Link>
  );
}
