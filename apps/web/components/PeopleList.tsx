'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { date, inr, num } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Async, Card, Empty, Icon, Page, Pill, Ring } from './ui';
import { PersonLink, profileHref } from './adminbits';

interface U { id: string; role: 'creator' | 'brand'; email: string; name: string; contact: string; status: string; createdAt: string; city: string | null; reliability: number | null; strength: number | null; earnedPaise: number; activeTasks: number; walletPaise: number | null; campaigns: number; plan: string | null }

export function PeopleList({ role }: { role: 'creator' | 'brand' }) {
  const list = useApi<U[]>(`/admin/users?role=${role}`);
  const router = useRouter();
  const [q, setQ] = useState(''); const [st, setSt] = useState('all');
  const isC = role === 'creator';
  return (
    <Page title={isC ? 'Creators' : 'Brands'} icon={isC ? 'person' : 'building'} tone={role}>
      <Async state={list}>{(all) => {
        const needle = q.trim().toLowerCase();
        const rows = all.filter((u) => (st === 'all' || u.status === st) && (!needle || `${u.name} ${u.contact} ${u.email} ${u.city ?? ''}`.toLowerCase().includes(needle)));
        return (
          <>
            <div className="filters">
              <label className="search" style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: 12, top: 11, color: 'var(--mut)' }}><Icon n="search" /></span>
                <input className="in" style={{ paddingLeft: 40 }} placeholder={`Search ${isC ? 'creators' : 'brands'} by name, email${isC ? ' or city' : ''}`} aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
              <select className="in sel" value={st} onChange={(e) => setSt(e.target.value)} aria-label="Status">
                <option value="all">All statuses ({all.length})</option>
                {['approved', 'pending', 'suspended', 'rejected'].map((s) => { const n = all.filter((u) => u.status === s).length; return n ? <option key={s} value={s}>{s[0]!.toUpperCase() + s.slice(1)} ({n})</option> : null; })}
              </select>
            </div>
            <Card className="pad0">{rows.length === 0 ? <Empty title={needle || st !== 'all' ? 'No one matches' : `No ${isC ? 'creators' : 'brands'} yet`} hint={needle || st !== 'all' ? 'Clear the search or filter.' : 'They appear here after registering.'} /> : (
              <div className="tw"><table className="tbl">
                <thead><tr>{isC ? <><th>Creator</th><th>City</th><th>Reliability</th><th>Active tasks</th><th>Earned</th></> : <><th>Brand</th><th>Plan</th><th>Wallet</th><th>Campaigns</th></>}<th>Status</th><th>Joined</th><th /></tr></thead>
                <tbody>{rows.map((u) => (
                  <tr key={u.id} className="go" tabIndex={0} onClick={() => router.push(profileHref(u.role, u.id))} onKeyDown={(e) => e.key === 'Enter' && router.push(profileHref(u.role, u.id))}>
                    <td><PersonLink id={u.id} role={u.role} name={u.name} size={38} sub={isC ? u.email : `${u.contact}, ${u.email}`} /></td>
                    {isC ? <>
                      <td>{u.city ?? '—'}</td>
                      <td>{u.reliability === null ? '—' : <span className="row" style={{ gap: 8 }}><Ring pct={u.reliability} label={String(u.reliability)} /></span>}</td>
                      <td>{num(u.activeTasks)}</td><td className="strong">{inr(u.earnedPaise)}</td>
                    </> : <>
                      <td>{u.plan ?? <span className="mut">None</span>}</td><td className="strong">{inr(u.walletPaise ?? 0)}</td><td>{num(u.campaigns)}</td>
                    </>}
                    <td><Pill s={u.status} /></td><td>{date(u.createdAt)}</td><td className="right"><Icon n="chev" /></td>
                  </tr>))}</tbody></table></div>)}</Card>
          </>); }}
      </Async>
    </Page>
  );
}
