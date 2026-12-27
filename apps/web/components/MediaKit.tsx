'use client';
/* Creators as brands meet them: a media kit with a topic banner, photo, channels and proof of delivery. */
import Link from 'next/link';
import { compact, num } from '@/lib/format';
import { TImg, Avatar, Icon, Ico3, Modal, type Icon3D } from './ui';
import { SaveButton, type CreatorCard } from './CreatorCards';

export const TOPICS = ['jobs', 'tech', 'fashion', 'food', 'travel', 'finance', 'education', 'gaming', 'lifestyle', 'business'] as const;
export const TOPIC_ICON: Record<string, string> = { jobs: 'building', tech: 'layers', fashion: 'tag', food: 'heart', travel: 'globe', finance: 'wallet', education: 'idcard', gaming: 'trophy', lifestyle: 'star', business: 'chart' };
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The banner for a creator's main topic. */
export const coverOf = (niches: string[]) => {
  const t = niches.find((n) => (TOPICS as readonly string[]).includes(n.toLowerCase()));
  return `/covers/cover-${t ? t.toLowerCase() : 'default'}.webp`;
};

/** A 3D icon for a channel, from the name the creator typed. Never a real platform logo. */
export function platOf(name: string): { icon: Icon3D; label: string } {
  const n = name.trim().toLowerCase();
  const label = !n || n === 'other' ? 'Other channel' : name.trim();
  if (/youtube|video|vimeo/.test(n)) return { icon: 'plat-video', label };
  if (/reel|short|moj|josh|tiktok|snap/.test(n)) return { icon: 'plat-reels', label };
  if (/insta|photo|pinterest|flickr/.test(n)) return { icon: 'plat-photo', label };
  if (/podcast|spotify|audio|radio|clubhouse/.test(n)) return { icon: 'plat-audio', label };
  if (/blog|medium|substack|linkedin|website|site|news/.test(n)) return { icon: 'plat-blog', label };
  return { icon: 'plat-chat', label };
}

/** One line of proof that this creator delivers. */
export const proofOf = (c: CreatorCard) => c.tasksDone
  ? `${c.tasksDone} ${c.tasksDone === 1 ? 'campaign' : 'campaigns'}${c.avgDeliveryPct !== null ? `, ${c.avgDeliveryPct}% delivered on average` : ''}`
  : 'New on CreatorPayin';

const relWord = (r: number) => (r >= 80 ? 'Excellent' : r >= 65 ? 'Good' : r >= 45 ? 'Fair' : 'Building');

/** A small reliability ring for cards. */
export const RelRing = ({ v, size = 44 }: { v: number; size?: number }) => (
  <span className={`mk-rel r-${v >= 65 ? 'hi' : v >= 45 ? 'mid' : 'lo'}`} style={{ width: size, height: size, ['--p' as string]: v }} title={`Reliability ${v} of 100`}><b>{v}</b></span>
);

/** A creator's media-kit card in the directory. */
export function MkCard({ c, onSaved, picked, onPick }: { c: CreatorCard; onSaved: (s: boolean) => void; picked?: boolean; onPick?: () => void }) {
  const chans = [...c.platforms].sort((a, b) => (b.followers ?? 0) - (a.followers ?? 0));
  return (
    <article className={`mk-card${picked ? ' picked' : ''}`}>
      <Link href={`/brand/creators/${c.id}`} className="mk-cover" aria-label={`Open ${c.name}'s profile`}>
        <TImg src={coverOf(c.niches)} alt="" loading="lazy" decoding="async" />
      </Link>
      <div className="mk-top-act"><SaveButton c={c} onChange={onSaved} />{onPick && <button type="button" className={`mk-pick${picked ? ' on' : ''}`} aria-pressed={!!picked} onClick={onPick} title="Compare"><Icon n={picked ? 'check' : 'layers'} /></button>}</div>
      <div className="mk-head">
        <Link href={`/brand/creators/${c.id}`} className="mk-av"><Avatar role="creator" name={c.name} size={68} src={c.avatarUrl} /></Link>
        <RelRing v={c.reliability} />
      </div>
      <div className="mk-id">
        <Link href={`/brand/creators/${c.id}`}><h3>{c.name}<span className="vtick" title="Verified by CreatorPayin"><Icon n="verified" /></span></h3></Link>
        <small>{[c.city, c.languages.slice(0, 2).join(', ')].filter(Boolean).join(', ') || 'India'}</small>
      </div>
      <div className={`mk-proof${c.tasksDone ? ' ok' : ''}`}><Icon n={c.tasksDone ? 'check' : 'star'} />{proofOf(c)}</div>
      <ul className="mk-ch">{chans.slice(0, 3).map((p, i) => { const pl = platOf(p.platform); return (
        <li key={i}><Ico3 n={pl.icon} size={26} /><span>{pl.label}</span><b>{p.followers ? compact(p.followers) : 'Not shared'}</b></li>); })}
        {chans.length === 0 && <li className="mut"><span>No channels listed</span></li>}
      </ul>
      <div className="mk-stats">
        <div><b>{compact(c.followers)}</b><small>Followers</small></div>
        <div><b>{c.avgViews ? compact(c.avgViews) : 'Not shared'}</b><small>Avg views</small></div>
        <div><b>{c.viewsDelivered ? compact(c.viewsDelivered) : '0'}</b><small>Delivered here</small></div>
      </div>
      {c.niches.length > 0 && <div className="mk-tags">{c.niches.slice(0, 3).map((n) => <span key={n}><Icon n={TOPIC_ICON[n.toLowerCase()] ?? 'tag'} />{cap(n)}</span>)}{c.niches.length > 3 && <span>+{c.niches.length - 3}</span>}</div>}
      <div className="mk-act">
        <Link className="btn" href={`/brand/campaigns/new?creator=${c.id}`}><Icon n="megaphone" />Invite</Link>
        <Link className="btn sec" href={`/brand/creators/${c.id}`}>Profile</Link>
      </div>
    </article>
  );
}

/** Side-by-side view of up to three creators, best value in each row marked. */
export function CompareSheet({ people, onClose, onRemove }: { people: CreatorCard[]; onClose: () => void; onRemove: (id: string) => void }) {
  const rows: { k: string; v: (c: CreatorCard) => number | null; f: (c: CreatorCard) => string }[] = [
    { k: 'Followers', v: (c) => c.followers, f: (c) => num(c.followers) },
    { k: 'Average views', v: (c) => c.avgViews, f: (c) => (c.avgViews ? num(c.avgViews) : 'Not shared') },
    { k: 'Reliability', v: (c) => c.reliability, f: (c) => `${c.reliability} (${relWord(c.reliability)})` },
    { k: 'Campaigns done', v: (c) => c.tasksDone, f: (c) => String(c.tasksDone) },
    { k: 'Views delivered here', v: (c) => c.viewsDelivered, f: (c) => num(c.viewsDelivered) },
    { k: 'Average delivery', v: (c) => c.avgDeliveryPct, f: (c) => (c.avgDeliveryPct !== null ? `${c.avgDeliveryPct}%` : 'No campaigns yet') },
    { k: 'Profile strength', v: (c) => c.profileStrength, f: (c) => `${c.profileStrength}/100` },
  ];
  return (
    <Modal title="Compare creators" onClose={onClose}>
      <div className="mkc" style={{ ['--n' as string]: people.length }}>
        <div className="mkc-row mkc-h"><span />{people.map((c) => (
          <div key={c.id} className="mkc-p"><TImg src={coverOf(c.niches)} alt="" /><Avatar role="creator" name={c.name} size={52} src={c.avatarUrl} /><b>{c.name}</b><small>{c.city ?? ''}</small>
            <button type="button" className="linkbtn" onClick={() => onRemove(c.id)}>Remove</button></div>))}</div>
        {rows.map((r) => {
          const vals = people.map((c) => r.v(c) ?? -1); const best = Math.max(...vals);
          return <div key={r.k} className="mkc-row"><span>{r.k}</span>{people.map((c, i) => <b key={c.id} className={vals[i] === best && best > 0 && people.length > 1 ? 'best' : ''}>{r.f(c)}</b>)}</div>;
        })}
        <div className="mkc-row"><span>Channels</span>{people.map((c) => <b key={c.id} className="mkc-ch">{c.platforms.map((p, i) => { const pl = platOf(p.platform); return <span key={i}><Ico3 n={pl.icon} size={20} />{p.followers ? compact(p.followers) : '—'}</span>; })}</b>)}</div>
        <div className="mkc-row"><span>Topics</span>{people.map((c) => <b key={c.id} className="mkc-t">{c.niches.map(cap).join(', ') || '—'}</b>)}</div>
        <div className="mkc-row"><span />{people.map((c) => <b key={c.id}><Link className="btn sm" href={`/brand/campaigns/new?creator=${c.id}`}>Invite</Link></b>)}</div>
      </div>
    </Modal>
  );
}
