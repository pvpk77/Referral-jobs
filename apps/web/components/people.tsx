'use client';
/**
 * Admin views of creators and brands: profile cards for browsing, a preview panel that opens beside them,
 * and the pieces the full profile page shares with that panel.
 */
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { ago, compact, date, inr, num } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { safeHref } from '@/lib/safe';
import { Avatar, Icon, Meter, Pill, RoleBadge, Skeleton } from './ui';
import { DecisionModal, SuspendModal } from './adminbits';

export type Role = 'creator' | 'brand';
export interface ListUser {
  id: string; role: Role; email: string; name: string; contact: string; status: string; createdAt: string; lastLogin: string | null; submittedAt: string | null; avatarUrl: string | null; emailVerified: boolean;
  city: string | null; reliability: number | null; strength: number | null; niches: string[]; languages: string[]; avgViews: number | null; followers: number; listed: boolean;
  businessType: string | null; earnedPaise: number; activeTasks: number; allTasks: number; deliveredViews: number; walletPaise: number | null; heldPaise: number; spentPaise: number; campaigns: number; running: number; plan: string | null;
}
export type Channel = { platform?: string; url: string; followers?: number };
export type Payout = null | { method: 'upi'; upiId: string } | { method: 'bank'; accountName: string; accountNumber: string; ifsc: string; bankName?: string };
interface Common {
  user: { id: string; role: Role; status: string; email: string; phone: string | null; name: string; createdAt: string; lastLogin: string | null; termsAcceptedAt: string | null; avatarUrl: string | null; submittedAt: string | null; gaps: string[] };
  payout: Payout; deliveredViews: number;
  requests: { id: string; amountPaise: number; status: string; at: string; paidAt: string | null; reference: string | null }[];
  tickets: { id: string; subject: string; status: string; updatedAt: string }[];
  history: { id: number; action: string; reason: string | null; at: string; actor: string | null }[];
}
export interface CreatorD extends Common {
  kind: 'creator';
  profile: { city: string | null; languages: string[]; niches: string[]; channels: Channel[]; avgViews: number | null; notes: string | null; strength: number; reliability: number; hasPan: boolean };
  money: { walletPaise: number; inPayoutPaise: number; earnedPaise: number; paidPaise: number }; claims: { approved: number; rejected: number; pending: number };
  work: { id: string; title: string; brand: string | null; status: string; viewsTarget: number; eligibleViews: number; rewardPaise: number; deadlineAt: string }[];
}
export interface BrandD extends Common {
  kind: 'brand';
  profile: { businessName: string; businessType: string | null; contact: string; website: string | null; gstin: string | null; address: string | null };
  plan: null | { name: string; expiresAt: string; used: number; limit: number | null }; money: { walletPaise: number; heldPaise: number; spentPaise: number };
  work: { id: string; title: string; status: string; budgetPaise: number; viewsTarget: number; eligibleViews: number; taskStatus: string | null; creator: string | null; createdAt: string }[];
}
export type Detail = CreatorD | BrandD;

export const payoutText = (p: Payout) => !p ? null : p.method === 'upi' ? `UPI ${p.upiId}` : `${p.accountName}, ${p.accountNumber}, ${p.ifsc}${p.bankName ? `, ${p.bankName}` : ''}`;
export const displayName = (x: Detail) => (x.kind === 'brand' ? x.profile.businessName : x.user.name);
const followersOf = (ch: Channel[]) => ch.reduce((a, c) => a + (c.followers ?? 0), 0);

/** One line that says where a non-approved account stands. */
export function standing(status: string, submittedAt: string | null, gaps?: string[]): string | null {
  if (status === 'suspended') return 'Suspended';
  if (status === 'rejected') return submittedAt ? 'Rejected, details sent again' : 'Rejected';
  if (status !== 'pending') return null;
  if (!submittedAt) return gaps?.length ? `Not sent yet. Missing ${gaps.slice(0, 2).join(', ')}${gaps.length > 2 ? ` and ${gaps.length - 2} more` : ''}` : 'Has not sent details yet';
  return `Sent for review ${ago(submittedAt)}`;
}

function Fig({ v, l, strong }: { v: ReactNode; l: string; strong?: boolean }) {
  return <div className={`fig${strong ? ' strong' : ''}`}><b>{v}</b><small>{l}</small></div>;
}

/* ---------------------------------------------------------------- cards */

export function PersonCard({ u, on, onOpen, picking, picked }: { u: ListUser; on: boolean; onOpen: () => void; picking?: boolean; picked?: boolean }) {
  const isC = u.role === 'creator';
  const note = standing(u.status, u.submittedAt);
  return (
    <button type="button" className={`pcard st-${u.status}${on ? ' on' : ''}${picking ? ' picking' : ''}${picked ? ' picked' : ''}`} onClick={onOpen} aria-pressed={picking ? !!picked : on}>
      {picking && <span className="pick" aria-hidden="true">{picked && <Icon n="check" />}</span>}
      <span className="pc-top">
        <Avatar role={u.role} name={u.name} size={52} src={u.avatarUrl} />
        <span className="pc-id">
          <b>{u.name}</b>
          <small>{isC ? (u.city ?? 'City not added') : [u.businessType, u.contact].filter(Boolean).join(', ')}</small>
        </span>
        <Pill s={u.status} />
      </span>
      {isC ? (
        <span className="pc-tags">{u.niches.length ? u.niches.slice(0, 3).map((n) => <span key={n} className="tg">{n}</span>) : <span className="tg none">No topics yet</span>}{u.niches.length > 3 && <span className="tg more">+{u.niches.length - 3}</span>}</span>
      ) : (
        <span className="pc-tags">{u.plan ? <span className="tg plan">{u.plan} plan</span> : <span className="tg none">No plan</span>}</span>
      )}
      <span className="pc-figs">
        {isC ? <>
          <Fig v={u.followers ? compact(u.followers) : '—'} l="Followers" strong />
          <Fig v={u.avgViews ? compact(u.avgViews) : '—'} l="Avg views" />
          <Fig v={inr(u.earnedPaise)} l="Earned" />
        </> : <>
          <Fig v={inr((u.walletPaise ?? 0) + u.heldPaise)} l="Wallet" strong />
          <Fig v={inr(u.spentPaise)} l="Spent" />
          <Fig v={num(u.campaigns)} l={u.running ? `Campaigns, ${u.running} live` : "Campaigns"} />
        </>}
      </span>
      <span className="pc-foot">
        {note ? <span className="pc-note"><Icon n="clock" />{note}</span> : isC && u.reliability !== null
          ? <span className="pc-rel"><Meter pct={u.reliability} /><small>Reliability {u.reliability}</small></span>
          : <small className="mut">{u.heldPaise ? `${inr(u.heldPaise)} reserved` : 'Nothing reserved'}</small>}
        <small className="mut">{u.lastLogin ? `Active ${ago(u.lastLogin)}` : `Joined ${date(u.createdAt)}`}</small>
      </span>
    </button>
  );
}

/* ---------------------------------------------------------------- shared profile pieces */

export function ReviewBox({ x, onAct }: { x: Detail; onAct: (a: 'approve' | 'reject' | 'restore') => void }) {
  const u = x.user;
  if (!['pending', 'rejected', 'suspended'].includes(u.status)) return null;
  const sent = !!u.submittedAt;
  const title = u.status === 'suspended' ? 'This account is suspended' : u.status === 'rejected' ? 'Verification was rejected' : sent ? 'Waiting for your decision' : 'Signed up, details not sent yet';
  const last = x.history.find((h) => h.reason && (h.action === 'user.reject' || h.action === 'user.suspend'));
  return (
    <div className={`review r-${u.status}${sent ? ' sent' : ''}`}>
      <span className="rv-ic"><Icon n={u.status === 'suspended' ? 'flag' : sent ? 'inbox' : 'clock'} /></span>
      <div className="rv-body">
        <b>{title}</b>
        <small>{u.status === 'pending' && sent ? `Sent ${ago(u.submittedAt!)}` : u.status === 'pending' ? `Joined ${ago(u.createdAt)}` : last?.reason ?? ''}</small>
        {u.gaps.length > 0 && u.status !== 'suspended' && <div className="rv-gaps">{u.gaps.map((g) => <span key={g}><Icon n="x" />{g}</span>)}</div>}
        {u.gaps.length === 0 && u.status === 'pending' && <div className="rv-gaps ok"><span><Icon n="check" />All details are in</span></div>}
      </div>
      <div className="rv-act">
        {u.status === 'suspended' ? <button className="btn" onClick={() => onAct('restore')}>Restore</button> : <>
          <button className="btn" onClick={() => onAct('approve')}><Icon n="check" />{sent || u.gaps.length === 0 ? 'Approve' : 'Approve anyway'}</button>
          {u.status === 'pending' && <button className="btn sec dangertext" onClick={() => onAct('reject')}>Reject</button>}
        </>}
      </div>
    </div>
  );
}

export function Metrics({ x }: { x: Detail }) {
  if (x.kind === 'creator') {
    const f = followersOf(x.profile.channels);
    return (
      <div className="mstrip">
        <Fig v={f ? compact(f) : '—'} l="Followers" strong />
        <Fig v={x.profile.avgViews ? compact(x.profile.avgViews) : '—'} l="Avg views a post" />
        <div className="fig"><b>{x.profile.reliability}<span className="of">/100</span></b><small>Reliability</small><Meter pct={x.profile.reliability} /></div>
        <Fig v={inr(x.money.earnedPaise)} l={`Earned, ${compact(x.deliveredViews)} views delivered`} />
      </div>);
  }
  return (
    <div className="mstrip">
      <Fig v={inr(x.money.walletPaise + x.money.heldPaise)} l={`Wallet, ${inr(x.money.heldPaise)} reserved`} strong />
      <Fig v={inr(x.money.spentPaise)} l={`Spent, ${compact(x.deliveredViews)} views delivered`} />
      <Fig v={x.plan?.name ?? 'None'} l={x.plan ? `Plan until ${date(x.plan.expiresAt)}` : 'Plan'} />
      <Fig v={num(x.work.length)} l={`Campaigns, ${x.work.filter((w) => ['live', 'approved'].includes(w.status)).length} running`} />
    </div>);
}

const PLATFORM: Record<string, string> = { instagram: 'IG', youtube: 'YT', facebook: 'FB', x: 'X', twitter: 'X', linkedin: 'IN', telegram: 'TG', whatsapp: 'WA', sharechat: 'SC', moj: 'MJ', josh: 'JS' };
export function Channels({ list }: { list: Channel[] }) {
  if (!list.length) return <p className="nil">No channels added</p>;
  return (
    <div className="chans">{list.map((c, i) => {
      const p = (c.platform ?? 'Link').toLowerCase();
      const handle = c.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
      return (
        <a key={i} className="chan" href={safeHref(c.url)} target="_blank" rel="noreferrer">
          <span className={`cb cb-${p}`}>{PLATFORM[p] ?? p.slice(0, 2).toUpperCase()}</span>
          <span className="cn"><b>{c.platform ?? 'Channel'}</b><small>{handle}</small></span>
          <span className="cf">{c.followers ? <><b>{compact(c.followers)}</b><small>followers</small></> : <small>No count</small>}</span>
          <Icon n="arrow" />
        </a>);
    })}</div>
  );
}

export function Facts({ x }: { x: Detail }) {
  const u = x.user;
  const row = (icon: string, label: string, value: ReactNode) => <div className="fact"><span className="fi2"><Icon n={icon} /></span><span><small>{label}</small><b>{value}</b></span></div>;
  if (x.kind === 'creator') return (
    <div className="facts2">
      {row('pin', 'City', x.profile.city ?? <span className="nil">Not added</span>)}
      {row('globe', 'Languages', x.profile.languages.join(', ') || <span className="nil">Not added</span>)}
      {row('phone', 'Phone', u.phone ?? <span className="nil">Not added</span>)}
      {row('idcard', 'PAN', x.profile.hasPan ? 'Provided' : <span className="nil">Not provided</span>)}
    </div>);
  return (
    <div className="facts2">
      {row('tag', 'Type', x.profile.businessType ?? <span className="nil">Not added</span>)}
      {row('person', 'Contact person', x.profile.contact)}
      {row('phone', 'Phone', u.phone ?? <span className="nil">Not added</span>)}
      {row('globe', 'Website', x.profile.website ? <a href={safeHref(x.profile.website)} target="_blank" rel="noreferrer">{x.profile.website.replace(/^https?:\/\//, '')}</a> : <span className="nil">Not added</span>)}
      {row('receipt', 'GSTIN', x.profile.gstin ? <span className="mono">{x.profile.gstin}</span> : <span className="nil">Not added</span>)}
      {row('building', 'Address', x.profile.address ?? <span className="nil">Not added</span>)}
    </div>);
}

/** Approve, reject, suspend and restore, with their confirmation dialogs. */
export function useDecisions(x: Detail | null, onDone: () => unknown, onDecided?: () => void) {
  const [act, setAct] = useState<null | 'approve' | 'reject' | 'suspend' | 'restore'>(null);
  const modal = x && act ? (() => {
    const who = { id: x.user.id, role: x.user.role, name: displayName(x) };
    return act === 'approve' || act === 'reject'
      ? <DecisionModal who={who} mode={act} onClose={() => setAct(null)} onDone={onDone} onDecided={onDecided} />
      : <SuspendModal who={who} restore={act === 'restore'} onClose={() => setAct(null)} onDone={onDone} />;
  })() : null;
  return { setAct, modal };
}

/* ---------------------------------------------------------------- preview panel */

export function PersonPanel({ id, role, onClose, onChanged, compare }: { id: string; role: Role; onClose: () => void; onChanged: () => void; compare?: { on: boolean; toggle: () => void } }) {
  const d = useApi<Detail>(`/admin/users/${id}`);
  const x = d.data && d.data.user.id === id ? d.data : null;
  const { setAct, modal } = useDecisions(x, () => { d.reload(); onChanged(); }, onClose);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const href = `/admin/${role === 'brand' ? 'brands' : 'creators'}/${id}`;
  return (
    <>
      <div className="pp-back" onClick={onClose} aria-hidden="true" />
      <aside className="ppanel" aria-label="Profile preview">
        <div className="pp-grip" aria-hidden="true" />
        <button className="pp-x" onClick={onClose} aria-label="Close"><Icon n="x" /></button>
        {!x ? (d.error ? <div className="pp-load"><p className="nil">{d.error}</p></div> : <Skeleton kind="panel" />) : (
          <div className="pp-in">
            <div className="pp-a">
              <div className="pp-head">
                <Avatar role={x.user.role} name={displayName(x)} size={72} src={x.user.avatarUrl} />
                <div>
                  <h2>{displayName(x)}</h2>
                  <div className="row wrap" style={{ gap: 6, marginTop: 4 }}><RoleBadge role={x.user.role} /><Pill s={x.user.status} /></div>
                  <small className="mut">{x.user.lastLogin ? `Active ${ago(x.user.lastLogin)}` : 'Never signed in'}, joined {date(x.user.createdAt)}</small>
                </div>
              </div>
              <a className="pp-mail" href={`mailto:${x.user.email}`}><Icon n="mail" />{x.user.email}</a>
              <ReviewBox x={x} onAct={setAct} />
              <Metrics x={x} />
              {x.kind === 'creator' && x.profile.notes && <section className="pp-sec"><h3>Audience</h3><p className="quote">{x.profile.notes}</p></section>}
            </div>
            <div className="pp-b">
              {x.kind === 'creator' && <>
                <section className="pp-sec"><h3>Posts about</h3><div className="tags">{x.profile.niches.length ? x.profile.niches.map((n) => <span key={n} className="tg">{n}</span>) : <span className="nil">No topics yet</span>}</div></section>
                <section className="pp-sec"><h3>Channels</h3><Channels list={x.profile.channels} /></section>
              </>}
              <section className="pp-sec"><h3>{x.kind === 'creator' ? 'Details' : 'Business'}</h3><Facts x={x} /></section>
              <section className="pp-sec"><h3>{x.kind === 'creator' ? 'Payouts' : 'Refunds'}</h3>
                <p className="pp-line"><Icon n="bank" />{payoutText(x.payout) ?? <span className="nil">No {x.kind === 'creator' ? 'payout' : 'refund'} details yet</span>}</p>
                {x.requests[0] && <p className="pp-line"><Icon n="receipt" />Last request {inr(x.requests[0].amountPaise)}, {ago(x.requests[0].at)} <Pill s={x.requests[0].status} /></p>}
              </section>
              <div className="pp-foot">
                <Link href={href} className="btn">Open full profile</Link>
                {compare && <button className="btn sec" onClick={compare.toggle}><Icon n={compare.on ? 'check' : 'layers'} />{compare.on ? 'In compare' : 'Compare'}</button>}
                {x.user.status === 'approved' && <button className="btn sec dangertext" onClick={() => setAct('suspend')}>Suspend</button>}
              </div>
            </div>
          </div>)}
      </aside>
      {modal}
    </>
  );
}

/* ---------------------------------------------------------------- compare */

type Row = { label: string; get: (u: ListUser) => number | null; show: (u: ListUser) => ReactNode; best?: 'high' | 'low' };
const pctPer100 = (u: ListUser) => (u.followers && u.avgViews ? (u.avgViews * 100) / u.followers : null);
const ROWS: Row[] = [
  { label: 'Followers', get: (u) => u.followers || null, show: (u) => (u.followers ? compact(u.followers) : '—'), best: 'high' },
  { label: 'Average views a post', get: (u) => u.avgViews, show: (u) => (u.avgViews ? compact(u.avgViews) : '—'), best: 'high' },
  { label: 'Views per 100 followers', get: pctPer100, show: (u) => { const v = pctPer100(u); return v === null ? '—' : v.toFixed(1); }, best: 'high' },
  { label: 'Reliability', get: (u) => u.reliability, show: (u) => (u.reliability === null ? '—' : <span className="cm-meter"><Meter pct={u.reliability} />{u.reliability}</span>), best: 'high' },
  { label: 'Profile strength', get: (u) => u.strength, show: (u) => (u.strength === null ? '—' : `${u.strength}/100`), best: 'high' },
  { label: 'Tasks taken', get: (u) => u.allTasks, show: (u) => num(u.allTasks), best: 'high' },
  { label: 'Working on now', get: (u) => u.activeTasks, show: (u) => num(u.activeTasks), best: 'low' },
  { label: 'Views delivered', get: (u) => u.deliveredViews, show: (u) => compact(u.deliveredViews), best: 'high' },
  { label: 'Earned', get: (u) => u.earnedPaise, show: (u) => inr(u.earnedPaise), best: 'high' },
];

export function Compare({ people, onRemove, onClose, onOpen }: { people: ListUser[]; onRemove: (id: string) => void; onClose: () => void; onOpen: (id: string) => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const bestOf = (r: Row) => {
    const vals = people.map(r.get).filter((v): v is number => v !== null);
    if (vals.length < 2 || new Set(vals).size < 2) return null;
    return r.best === 'low' ? Math.min(...vals) : Math.max(...vals);
  };
  return (
    <div className="cmp-back" onClick={onClose}>
      <div className="cmp" role="dialog" aria-modal="true" aria-label="Compare creators" onClick={(e) => e.stopPropagation()}>
        <div className="cmp-head"><h2>Compare creators</h2><button className="pp-x" style={{ position: 'static' }} onClick={onClose} aria-label="Close"><Icon n="x" /></button></div>
        <div className="cmp-scroll">
          <table className="cmp-t" style={{ ['--n' as string]: people.length }}>
            <thead><tr><th className="cm-lab" />{people.map((u) => (
              <th key={u.id}>
                <div className="cm-who">
                  <button className="cm-rm" onClick={() => onRemove(u.id)} aria-label={`Remove ${u.name}`}><Icon n="x" /></button>
                  <Avatar role="creator" name={u.name} size={64} src={u.avatarUrl} />
                  <b>{u.name}</b><small>{u.city ?? 'City not added'}</small><Pill s={u.status} />
                </div>
              </th>))}</tr></thead>
            <tbody>
              {ROWS.map((r) => { const best = bestOf(r); return (
                <tr key={r.label}><th className="cm-lab">{r.label}</th>{people.map((u) => {
                  const win = best !== null && r.get(u) === best;
                  return <td key={u.id} className={win ? 'win' : ''}>{r.show(u)}{win && <span className="cm-best">Best</span>}</td>; })}</tr>); })}
              <tr><th className="cm-lab">Posts about</th>{people.map((u) => <td key={u.id}><div className="tags">{u.niches.length ? u.niches.map((n) => <span key={n} className="tg">{n}</span>) : <span className="nil">None</span>}</div></td>)}</tr>
              <tr><th className="cm-lab">Languages</th>{people.map((u) => <td key={u.id}>{u.languages.join(', ') || <span className="nil">Not added</span>}</td>)}</tr>
              <tr><th className="cm-lab">Last active</th>{people.map((u) => <td key={u.id}>{u.lastLogin ? ago(u.lastLogin) : <span className="nil">Never</span>}</td>)}</tr>
              <tr><th className="cm-lab" />{people.map((u) => <td key={u.id}><button className="btn sec" onClick={() => onOpen(u.id)}>View profile</button></td>)}</tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
