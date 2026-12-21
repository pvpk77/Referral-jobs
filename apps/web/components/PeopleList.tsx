'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { compact, inr, num } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Async, Avatar, Empty, Icon, Page } from './ui';
import { Compare, PersonCard, PersonPanel, type ListUser, type Role } from './people';

const STATUS: [string, string][] = [['all', 'All'], ['pending', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['suspended', 'Suspended']];
/** "All" means the people you work with: approved and waiting. Rejected and suspended have their own chips. */
const inAll = (s: string) => s === 'approved' || s === 'pending';
const MAX_COMPARE = 4;
const SORTS: Record<Role, [string, string][]> = {
  creator: [['new', 'Newest'], ['reach', 'Most followers'], ['earned', 'Most earned'], ['reliable', 'Most reliable'], ['active', 'Recently active']],
  brand: [['new', 'Newest'], ['wallet', 'Biggest wallet'], ['spent', 'Most spent'], ['campaigns', 'Most campaigns'], ['active', 'Recently active']],
};
const t = (s: string | null) => (s ? new Date(s).getTime() : 0);
const key: Record<string, (u: ListUser) => number> = {
  new: (u) => t(u.createdAt), reach: (u) => u.followers, earned: (u) => u.earnedPaise, reliable: (u) => u.reliability ?? 0, active: (u) => t(u.lastLogin),
  wallet: (u) => (u.walletPaise ?? 0) + u.heldPaise, spent: (u) => u.spentPaise, campaigns: (u) => u.campaigns,
};

export function PeopleList({ role }: { role: Role }) {
  const list = useApi<ListUser[]>(`/admin/users?role=${role}`);
  const router = useRouter(); const sp = useSearchParams();
  const [q, setQ] = useState(''); const [st, setSt] = useState('all'); const [sort, setSort] = useState('new');
  const [picking, setPicking] = useState(false); const [picks, setPicks] = useState<string[]>([]); const [comparing, setComparing] = useState(false);
  const togglePick = (id: string) => setPicks((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_COMPARE ? p : [...p, id]));
  const open = sp.get('p');
  const isC = role === 'creator';
  const setOpen = useCallback((id: string | null) => {
    const u = new URL(window.location.href);
    if (id) u.searchParams.set('p', id); else u.searchParams.delete('p');
    router.replace(u.pathname + u.search, { scroll: false });
  }, [router]);
  const close = useCallback(() => setOpen(null), [setOpen]);

  const summary = useMemo(() => {
    const all = list.data ?? []; const ok = all.filter((u) => u.status === 'approved');
    return isC ? []
      : [[num(ok.length), 'Approved brands'], [inr(all.reduce((a, u) => a + (u.walletPaise ?? 0) + u.heldPaise, 0)), 'In brand wallets'], [inr(all.reduce((a, u) => a + u.heldPaise, 0)), 'Reserved for campaigns'], [inr(all.reduce((a, u) => a + u.spentPaise, 0)), 'Spent on views']];
  }, [list.data, isC]);

  return (
    <Page title={isC ? 'Creators' : 'Brands'} icon={isC ? 'person' : 'building'} tone={role}>
      <Async state={list} sk="cards">{(all) => {
        const needle = q.trim().toLowerCase();
        const counts = Object.fromEntries(STATUS.map(([s]) => [s, all.filter((u) => (s === 'all' ? inAll(u.status) : u.status === s)).length]));
        const rows = all
          .filter((u) => (st === 'all' ? inAll(u.status) : u.status === st) && (!needle || `${u.name} ${u.contact} ${u.email} ${u.city ?? ''} ${u.niches.join(' ')} ${u.businessType ?? ''}`.toLowerCase().includes(needle)))
          .sort((a, b) => key[sort]!(b) - key[sort]!(a));
        return (
          <>
            {summary.length > 0 && <div className="psum">{summary.map(([v, l]) => <div key={l}><b>{v}</b><small>{l}</small></div>)}</div>}
            <div className="pbar">
              <div className="stchips" role="group" aria-label="Status">
                {STATUS.filter(([s]) => s === 'all' || counts[s]).map(([s, l]) => (
                  <button key={s} className={`stc s-${s}${st === s ? ' on' : ''}`} aria-pressed={st === s} onClick={() => setSt(s)}>{l}<span>{counts[s]}</span></button>))}
              </div>
              <label className="psearch"><Icon n="search" /><input placeholder={isC ? 'Search name, city or topic' : 'Search business, person or email'} aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
              {isC && <button className={`btn sec cmpbtn${picking ? ' on' : ''}`} aria-pressed={picking} onClick={() => { setPicking(!picking); if (picking) setPicks([]); else setOpen(null); }}><Icon n="layers" />{picking ? 'Done' : 'Compare'}</button>}
              <label className="psort"><span className="sr-only">Sort</span><select value={sort} onChange={(e) => setSort(e.target.value)}>{SORTS[role].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            </div>
            <div className={`pwrap${open && !picking ? ' has-panel' : ''}${picking || picks.length ? ' with-bar' : ''}`}>
              {rows.length === 0
                ? <div className="pempty"><Empty art="no-results" title={needle || st !== 'all' ? 'No one matches' : `No ${isC ? 'creators' : 'brands'} yet`} hint={needle || st !== 'all' ? 'Clear the search or pick another status.' : 'They appear here after they sign up.'} /></div>
                : <div className="pgrid">{rows.map((u) => <PersonCard key={u.id} u={u} on={!picking && open === u.id} picking={picking} picked={picks.includes(u.id)} onOpen={() => (picking ? togglePick(u.id) : setOpen(open === u.id ? null : u.id))} />)}</div>}
              {open && !picking && <PersonPanel id={open} role={role} onClose={close} onChanged={list.reload} compare={isC ? { on: picks.includes(open), toggle: () => togglePick(open) } : undefined} />}
            </div>
            {isC && (picking || picks.length > 0) && (
              <div className="cmpbar" role="region" aria-label="Compare">
                <div className="cb-avs">{picks.map((id) => { const u = all.find((x) => x.id === id); return u ? <span key={id} title={u.name}><Avatar role="creator" name={u.name} size={34} src={u.avatarUrl} /></span> : null; })}</div>
                <span className="cb-t">{picks.length === 0 ? `Pick up to ${MAX_COMPARE} creators` : picks.length === 1 ? 'Pick one more' : `${picks.length} selected${picks.length === MAX_COMPARE ? ', that is the most' : ''}`}</span>
                {picks.length > 0 && <button className="linkbtn" onClick={() => setPicks([])}>Clear</button>}
                <button className="btn gold" disabled={picks.length < 2} onClick={() => setComparing(true)}>Compare{picks.length >= 2 ? ` ${picks.length}` : ''}</button>
              </div>)}
            {comparing && <Compare people={picks.map((id) => all.find((x) => x.id === id)).filter((x): x is ListUser => !!x)}
              onRemove={(id) => { const next = picks.filter((x) => x !== id); setPicks(next); if (next.length < 2) setComparing(false); }}
              onClose={() => setComparing(false)} onOpen={(id) => { setComparing(false); setPicking(false); setOpen(id); }} />}
          </>); }}
      </Async>
    </Page>
  );
}
