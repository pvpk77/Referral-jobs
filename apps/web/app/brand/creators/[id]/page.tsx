'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { compact, date, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import type { BrandCampaign } from '@/lib/brand';
import { TImg, Async, Avatar, Icon, Ico3, Modal, Page } from '@/components/ui';
import { RelRing, TOPIC_ICON, cap, coverOf, platOf } from '@/components/MediaKit';
import { TaskRing } from '@/components/live';
import { SaveButton, type CreatorCard } from '@/components/CreatorCards';

type Full = CreatorCard & { recent: { category: string | null; deliveryPct: number; views: number; at: string }[] };

export default function CreatorProfile() {
  const id = String(useParams().id);
  const d = useApi<Full>(`/brand/creators/${id}`);
  const [c, setC] = useState<Full | null>(null);
  const [ask, setAsk] = useState(false);
  useEffect(() => { if (d.data) setC(d.data); }, [d.data]);
  return (
    <Page title="Creator" icon="person" tone="brand" actions={<Link className="btn sec" href="/brand/creators">All creators</Link>}>
      <div className="dxp mkp">
      <Async state={{ ...d, data: c }} sk="detail">{(x) => {
        const chans = [...x.platforms].sort((a, b) => (b.followers ?? 0) - (a.followers ?? 0));
        const maxF = Math.max(1, ...chans.map((p) => p.followers ?? 0));
        const fits = [...new Set([...x.recent.map((r) => r.category).filter((v): v is string => !!v), ...x.niches].map((n) => n.toLowerCase()))].slice(0, 5);
        return (
        <>
          <section className="mkp-hero">
            <TImg className="mkp-cover" src={coverOf(x.niches)} alt="" />
            <div className="mkp-main">
              <Avatar role="creator" name={x.name} size={120} src={x.avatarUrl} />
              <div className="mkp-id">
                <h1>{x.name}<span className="vtick" title="Verified by CreatorPayin"><Icon n="verified" /></span></h1>
                <div className="mut">{[x.city, x.languages.join(', ')].filter(Boolean).join(', ')}</div>
                {x.niches.length > 0 && <div className="mk-tags">{x.niches.map((n) => <span key={n}><Icon n={TOPIC_ICON[n.toLowerCase()] ?? 'tag'} />{cap(n)}</span>)}</div>}
              </div>
              <div className="mkp-act">
                <SaveButton big c={x} onChange={(s) => setC({ ...x, saved: s })} />
                <button className="btn sec" onClick={() => setAsk(true)}>Add to a campaign</button>
                <Link className="btn gold" href={`/brand/campaigns/new?creator=${x.id}`}><Icon n="megaphone" />Invite to a new campaign</Link>
              </div>
            </div>
          </section>

          <div className="mkp-stats">
            <div><Ico3 n="people" size={40} /><span><small>Total followers</small><b>{compact(x.followers)}</b><em>across {x.platforms.length} {x.platforms.length === 1 ? 'channel' : 'channels'}</em></span></div>
            <div><Ico3 n="eye" size={40} /><span><small>Average views per post</small><b className={x.avgViews ? '' : 'na'}>{x.avgViews ? compact(x.avgViews) : 'Not shared'}</b><em>as stated by the creator</em></span></div>
            <div><Ico3 n="chart" size={40} /><span><small>Real views delivered here</small><b>{compact(x.viewsDelivered)}</b><em>{x.tasksDone} {x.tasksDone === 1 ? 'campaign' : 'campaigns'} completed</em></span></div>
            <div><RelRing v={x.reliability} size={52} /><span><small>Reliability</small><b>{x.reliability}<i>/100</i></b><em>{x.avgDeliveryPct !== null ? `${x.avgDeliveryPct}% average delivery` : 'Grows with every campaign'}</em></span></div>
          </div>

          <div className="dx-grid">
            <div className="dx-main">
              <section className="dx-card"><h3>Channels</h3>
                {chans.length === 0 ? <p className="mut" style={{ margin: 0 }}>No channels listed.</p> : <ul className="mkp-ch">{chans.map((p, i) => { const pl = platOf(p.platform); return (
                  <li key={i}><Ico3 n={pl.icon} size={40} /><div><div className="mkp-ch-t"><b>{pl.label}</b><span>{p.followers ? `${num(p.followers)} followers` : 'Followers not shared'}</span></div>
                    <div className="mkp-bar"><i style={{ width: `${Math.max(3, ((p.followers ?? 0) / maxF) * 100)}%` }} /></div></div></li>); })}</ul>}
                <small className="mut">Our team opened and checked these channels when verifying this creator. Links stay private so work stays on CreatorPayin.</small>
              </section>
              <section className="dx-card"><h3>Results on CreatorPayin</h3>
                {x.recent.length === 0 ? <div className="dx-quiet" style={{ padding: 0 }}><Icon n="star" /><span>No finished campaigns yet. New creators are checked by our team before they join, and their reliability grows with each campaign.</span></div> : (
                  <div className="mkp-res">{x.recent.map((r, i) => (
                    <div key={i} className="mkp-r">
                      <TaskRing pct={r.deliveryPct} size={54} />
                      <div><b>{r.category ? `${cap(r.category)} campaign` : 'Campaign'}</b><small>{num(r.views)} real views, finished {date(r.at)}</small></div>
                      <span className={`mkp-tag${r.deliveryPct >= 100 ? ' full' : ''}`}>{r.deliveryPct >= 100 ? 'Full target' : `${r.deliveryPct}% delivered`}</span>
                    </div>))}</div>)}
              </section>
            </div>
            <aside className="dx-side">
              <section className="dx-card"><h3>Audience</h3>
                <p style={{ margin: '0 0 12px' }}>{x.audience || 'This creator has not described their audience yet.'}</p>
                <div className="dsp-row" style={{ marginTop: 0 }}><span>Languages</span><b>{x.languages.join(', ') || '—'}</b></div>
                <div className="dsp-row"><span>City</span><b>{x.city ?? '—'}</b></div>
                <div className="dsp-row"><span>Profile strength</span><b>{x.profileStrength}/100</b></div>
                <div className="dsp-row"><span>On CreatorPayin since</span><b>{date(x.memberSince)}</b></div>
              </section>
              {fits.length > 0 && <section className="dx-card"><h3>Works well for</h3><div className="mk-tags big">{fits.map((n) => <span key={n}><Icon n={TOPIC_ICON[n] ?? 'tag'} />{cap(n)}</span>)}</div></section>}
              <section className="dx-card mkp-cta"><Ico3 n="form-creators" size={72} /><b>Want {x.name.split(' ')[0]} on your next campaign?</b><span>We ask them first when we match it. You pay only for real views delivered.</span><Link className="btn" href={`/brand/campaigns/new?creator=${x.id}`}>Start a campaign</Link></section>
            </aside>
          </div>
          {ask && <RequestModal creator={x} onClose={() => setAsk(false)} />}
        </>); }}
      </Async>
      </div>
    </Page>
  );
}

function RequestModal({ creator, onClose }: { creator: Full; onClose: () => void }) {
  const camps = useApi<(BrandCampaign & { preferred: { id: string }[] })[]>('/brand/campaigns');
  const { run, busy } = useAction();
  const open = (camps.data ?? []).filter((c) => ['submitted', 'approved'].includes(c.status) && (!c.task || c.task.status === 'posted'));
  return (
    <Modal title={`Request ${creator.name}`} onClose={onClose}>
      <div className="col">
        <p className="mut" style={{ margin: 0 }}>Our team sees your request when matching the campaign. We assign this creator if they are free and the campaign fits.</p>
        {camps.loading && !camps.data ? <div className="mut">Loading…</div> : open.length === 0
          ? <div className="col"><div className="note">You have no campaign waiting for a creator.</div><Link className="btn" href={`/brand/campaigns/new?creator=${creator.id}`}>Create a campaign with {creator.name.split(' ')[0]}</Link></div>
          : <div className="pick">{open.map((c) => {
            const already = c.preferred.some((p) => p.id === creator.id);
            return (
              <div key={c.id} className="pick-row"><div><b>{c.title}</b><small className="mut">{c.status === 'submitted' ? 'In review' : 'Approved, finding a creator'}{c.preferred.length ? `, ${c.preferred.length} requested` : ''}</small></div>
                <button className="btn sm" disabled={busy || already || c.preferred.length >= 5} onClick={async () => { if (await run(() => api(`/brand/campaigns/${c.id}/preferred-creators`, { method: 'PUT', body: { creatorIds: [...c.preferred.map((p) => p.id), creator.id] } }), 'Request sent')) { camps.reload(); } }}>{already ? 'Requested' : 'Request'}</button></div>);
          })}<Link className="btn sec" href={`/brand/campaigns/new?creator=${creator.id}`}>Or create a new campaign</Link></div>}
      </div>
    </Modal>
  );
}
