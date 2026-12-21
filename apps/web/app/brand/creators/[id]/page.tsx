'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { compact, date, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import type { BrandCampaign } from '@/lib/brand';
import { Async, Avatar, Card, Icon, Meter, Modal, Page } from '@/components/ui';
import { SaveButton, relTone, type CreatorCard } from '@/components/CreatorCards';

type Full = CreatorCard & { recent: { category: string | null; deliveryPct: number; views: number; at: string }[] };

export default function CreatorProfile() {
  const id = String(useParams().id);
  const d = useApi<Full>(`/brand/creators/${id}`);
  const [c, setC] = useState<Full | null>(null);
  const [ask, setAsk] = useState(false);
  useEffect(() => { if (d.data) setC(d.data); }, [d.data]);
  return (
    <Page title="Creator" icon="person" tone="brand" actions={<Link className="btn sec" href="/brand/creators">All creators</Link>}>
      <Async state={{ ...d, data: c }} sk="detail">{(x) => (
        <>
          <section className="card cprof">
            <div className={`cp-band n${(x.niches[0]?.length ?? 0) % 4}`} aria-hidden="true" />
            <div className="cp-main">
              <Avatar role="creator" name={x.name} size={112} src={x.avatarUrl} />
              <div className="cp-id">
                <h2>{x.name}<span className="vtick" title="Verified by CreatorPayin"><Icon n="verified" /></span></h2>
                <div className="mut">{[x.city, x.languages.join(', ')].filter(Boolean).join(' · ')}</div>
                {x.niches.length > 0 && <div className="cc-tags">{x.niches.map((n) => <span key={n}>{n}</span>)}</div>}
              </div>
              <div className="cp-act">
                <SaveButton big c={x} onChange={(s) => setC({ ...x, saved: s })} />
                <button className="btn" onClick={() => setAsk(true)}><Icon n="megaphone" />Request for a campaign</button>
              </div>
            </div>
          </section>
          <div className="grid g4 strip">
            <div className="stat card"><small>Total followers</small><b>{compact(x.followers)}</b><small className="mut">across {x.platforms.length} {x.platforms.length === 1 ? 'channel' : 'channels'}</small></div>
            <div className="stat card"><small>Average views per post</small><b>{x.avgViews ? compact(x.avgViews) : '–'}</b><small className="mut">as stated by the creator</small></div>
            <div className="stat card"><small>Views delivered here</small><b>{compact(x.viewsDelivered)}</b><small className="mut">{x.tasksDone} {x.tasksDone === 1 ? 'campaign' : 'campaigns'} completed</small></div>
            <div className="stat card"><small>Reliability</small><b className={`rel ${relTone(x.reliability)}`}>{x.reliability}<span className="of">/100</span></b><span className="meters"><Meter pct={x.reliability} /></span></div>
          </div>
          <div className="grid g2" style={{ alignItems: 'start' }}>
            <Card title="Channels">
              <ul className="chlist">{x.platforms.length === 0 ? <li className="mut">No channels listed</li> : x.platforms.map((p, i) => (
                <li key={i}><span className="pl-ic">{p.platform.slice(0, 2)}</span><b>{p.platform}</b><span className="sp" /><span>{p.followers ? `${num(p.followers)} followers` : 'Followers not stated'}</span></li>))}</ul>
              <small className="mut">Our team checked these channels when verifying this creator. Links stay private to keep work on CreatorPayin.</small>
            </Card>
            <Card title="Audience">
              <p style={{ margin: 0 }}>{x.audience || 'This creator has not described their audience yet.'}</p>
              <div className="kvs">
                <div><small>Average delivery</small><b>{x.avgDeliveryPct !== null ? `${x.avgDeliveryPct}%` : '–'}</b></div>
                <div><small>Profile strength</small><b>{x.profileStrength}/100</b></div>
                <div><small>On CreatorPayin since</small><b>{date(x.memberSince)}</b></div>
              </div>
            </Card>
          </div>
          {x.recent.length > 0 && (
            <Card title="Recent campaigns" className="pad0">
              <div className="tw"><table className="tbl"><thead><tr><th>Finished</th><th>Topic</th><th className="right">Views delivered</th><th className="right">Of target</th></tr></thead>
                <tbody>{x.recent.map((r, i) => <tr key={i}><td>{date(r.at)}</td><td>{r.category ?? '–'}</td><td className="right">{num(r.views)}</td><td className="right">{r.deliveryPct}%</td></tr>)}</tbody></table></div>
            </Card>)}
          {ask && <RequestModal creator={x} onClose={() => setAsk(false)} />}
        </>)}
      </Async>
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
