'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { compact, inr, num } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Async, Empty, Icon, Page } from './ui';
import { PersonCard, PersonPanel, type ListUser, type Role } from './people';

const STATUS: [string, string][] = [['all', 'All'], ['pending', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['suspended', 'Suspended']];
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
    return isC
      ? [[num(ok.length), 'Approved creators'], [compact(ok.reduce((a, u) => a + u.followers, 0)), 'Combined followers'], [num(all.reduce((a, u) => a + u.activeTasks, 0)), 'Working on tasks now'], [inr(all.reduce((a, u) => a + u.earnedPaise, 0)), 'Earned in total']]
      : [[num(ok.length), 'Approved brands'], [inr(all.reduce((a, u) => a + (u.walletPaise ?? 0) + u.heldPaise, 0)), 'In brand wallets'], [inr(all.reduce((a, u) => a + u.heldPaise, 0)), 'Reserved for campaigns'], [inr(all.reduce((a, u) => a + u.spentPaise, 0)), 'Spent on views']];
  }, [list.data, isC]);

  return (
    <Page title={isC ? 'Creators' : 'Brands'} icon={isC ? 'person' : 'building'} tone={role}>
      <Async state={list}>{(all) => {
        const needle = q.trim().toLowerCase();
        const counts = Object.fromEntries(STATUS.map(([s]) => [s, s === 'all' ? all.length : all.filter((u) => u.status === s).length]));
        const rows = all
          .filter((u) => (st === 'all' || u.status === st) && (!needle || `${u.name} ${u.contact} ${u.email} ${u.city ?? ''} ${u.niches.join(' ')} ${u.businessType ?? ''}`.toLowerCase().includes(needle)))
          .sort((a, b) => key[sort]!(b) - key[sort]!(a));
        return (
          <>
            <div className="psum">{summary.map(([v, l]) => <div key={l}><b>{v}</b><small>{l}</small></div>)}</div>
            <div className="pbar">
              <div className="stchips" role="group" aria-label="Status">
                {STATUS.filter(([s]) => s === 'all' || counts[s]).map(([s, l]) => (
                  <button key={s} className={`stc s-${s}${st === s ? ' on' : ''}`} aria-pressed={st === s} onClick={() => setSt(s)}>{l}<span>{counts[s]}</span></button>))}
              </div>
              <label className="psearch"><Icon n="search" /><input placeholder={isC ? 'Search name, city or topic' : 'Search business, person or email'} aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
              <label className="psort"><span className="sr-only">Sort</span><select value={sort} onChange={(e) => setSort(e.target.value)}>{SORTS[role].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            </div>
            <div className={`pwrap${open ? ' has-panel' : ''}`}>
              {rows.length === 0
                ? <div className="pempty"><Empty title={needle || st !== 'all' ? 'No one matches' : `No ${isC ? 'creators' : 'brands'} yet`} hint={needle || st !== 'all' ? 'Clear the search or pick another status.' : 'They appear here after they sign up.'} /></div>
                : <div className="pgrid">{rows.map((u) => <PersonCard key={u.id} u={u} on={open === u.id} onOpen={() => setOpen(open === u.id ? null : u.id)} />)}</div>}
              {open && <PersonPanel id={open} role={role} onClose={close} onChanged={list.reload} />}
            </div>
          </>); }}
      </Async>
    </Page>
  );
}
