'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { compact } from '@/lib/format';
import { useToast } from '@/lib/hooks';
import { Avatar, Icon } from './ui';

export interface CreatorCard {
  id: string; name: string; avatarUrl: string | null; city: string | null; languages: string[]; niches: string[];
  platforms: { platform: string; followers: number | null }[]; followers: number; avgViews: number | null;
  reliability: number; profileStrength: number; tasksDone: number; viewsDelivered: number; avgDeliveryPct: number | null;
  memberSince: string; saved: boolean; audience?: string | null;
}

export const relTone = (r: number) => (r >= 70 ? 'hi' : r >= 40 ? 'mid' : 'lo');

export function SaveButton({ c, onChange, big }: { c: CreatorCard; onChange: (saved: boolean) => void; big?: boolean }) {
  const toast = useToast();
  return (
    <button type="button" className={`savebtn${c.saved ? ' on' : ''}${big ? ' big' : ''}`} aria-pressed={c.saved} aria-label={c.saved ? `Remove ${c.name} from saved` : `Save ${c.name}`}
      onClick={async (e) => {
        e.preventDefault(); e.stopPropagation();
        const next = !c.saved; onChange(next);
        try { await api(`/brand/saved-creators/${c.id}`, { method: next ? 'PUT' : 'DELETE' }); toast(next ? 'Saved. Pick saved creators when you create a campaign.' : 'Removed from saved'); }
        catch { onChange(!next); toast('Could not save. Try again.', true); }
      }}>
      <Icon n="heart" />{big && (c.saved ? 'Saved' : 'Save')}
    </button>
  );
}

/** One creator as a brand sees them: who they are, what they post about, and the reach they bring. */
export function CreatorTile({ c, onSaved }: { c: CreatorCard; onSaved: (s: boolean) => void }) {
  return (
    <Link href={`/brand/creators/${c.id}`} className="ccard">
      <div className={`cc-band n${(c.niches[0]?.length ?? 0) % 4}`} aria-hidden="true" />
      <SaveButton c={c} onChange={onSaved} />
      <div className="cc-av"><Avatar role="creator" name={c.name} size={76} src={c.avatarUrl} /></div>
      <div className="cc-id">
        <h3>{c.name}<span className="vtick" title="Verified by CreatorPayin"><Icon n="verified" /></span></h3>
        <small>{[c.city, c.languages.slice(0, 2).join(', ')].filter(Boolean).join(' · ') || 'India'}</small>
      </div>
      {c.niches.length > 0 && <div className="cc-tags">{c.niches.slice(0, 3).map((n) => <span key={n}>{n}</span>)}{c.niches.length > 3 && <span>+{c.niches.length - 3}</span>}</div>}
      <div className="cc-stats">
        <div><b>{compact(c.followers)}</b><small>Followers</small></div>
        <div><b>{c.avgViews ? compact(c.avgViews) : '–'}</b><small>Avg views</small></div>
        <div><b className={`rel ${relTone(c.reliability)}`}>{c.reliability}</b><small>Reliability</small></div>
      </div>
      <div className="cc-foot">
        <span className="cc-plat">{c.platforms.slice(0, 3).map((p, i) => <span key={i}>{p.platform}{p.followers ? ` ${compact(p.followers)}` : ''}</span>)}</span>
        <span className="cc-done">{c.tasksDone ? `${c.tasksDone} campaign${c.tasksDone === 1 ? '' : 's'} done` : 'New on CreatorPayin'}</span>
      </div>
    </Link>
  );
}
