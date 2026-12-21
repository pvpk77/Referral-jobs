'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import { useApi, useDeferred } from '@/lib/hooks';
import { Async, Empty, Icon, Page } from '@/components/ui';
import { PersonCard, PersonPanel, type ListUser } from '@/components/people';

/** Everyone waiting to be verified, as the same cards as Creators and Brands. Sent forms come first. */
export default function Registrations() {
  const list = useApi<ListUser[]>('/admin/users?status=pending');
  const router = useRouter(); const sp = useSearchParams();
  const [tab, setTab] = useState<'sent' | 'browsing'>('sent');
  const [role, setRole] = useState<'all' | 'creator' | 'brand'>('all');
  const [q, setQ] = useState('');
  const open = sp.get('p');
  const setOpen = useCallback((id: string | null) => {
    const u = new URL(window.location.href);
    if (id) u.searchParams.set('p', id); else u.searchParams.delete('p');
    router.replace(u.pathname + u.search, { scroll: false });
  }, [router]);
  const close = useCallback(() => setOpen(null), [setOpen]);
  const { hidden } = useDeferred();
  return (
    <Page title="Registrations" icon="inbox">
      <Async state={list} sk="cards">{(raw) => {
        const all = raw.filter((u) => u.emailVerified && !hidden.has(u.id));
        const sent = all.filter((u) => u.submittedAt).sort((a, b) => +new Date(a.submittedAt!) - +new Date(b.submittedAt!));
        const browsing = all.filter((u) => !u.submittedAt);
        const needle = q.trim().toLowerCase();
        const rows = (tab === 'sent' ? sent : browsing).filter((u) => (role === 'all' || u.role === role) && (!needle || `${u.name} ${u.contact} ${u.email} ${u.city ?? ''}`.toLowerCase().includes(needle)));
        const openRole = all.find((u) => u.id === open)?.role ?? 'creator';
        const n = (r: 'creator' | 'brand') => (tab === 'sent' ? sent : browsing).filter((u) => u.role === r).length;
        // Stage counts follow the Creators/Brands filter, so a count never points at an empty list.
        const ofRole = (xs: typeof all) => xs.filter((u) => role === 'all' || u.role === role).length;
        const hiddenByRole = role !== 'all' && !needle ? (tab === 'sent' ? sent : browsing).length - n(role) : 0;
        return (
          <>
            <div className="pbar">
              <div className="stchips" role="group" aria-label="Stage">
                <button className={`stc s-pending${tab === 'sent' ? ' on' : ''}`} aria-pressed={tab === 'sent'} onClick={() => setTab('sent')}>To verify<span>{ofRole(sent)}</span></button>
                <button className={`stc${tab === 'browsing' ? ' on' : ''}`} aria-pressed={tab === 'browsing'} onClick={() => setTab('browsing')}>Not sent yet<span>{ofRole(browsing)}</span></button>
                <span className="stsep" aria-hidden="true" />
                {(['all', 'creator', 'brand'] as const).map((r) => (
                  <button key={r} className={`stc sm${role === r ? ' on' : ''}`} aria-pressed={role === r} onClick={() => setRole(r)}>{r === 'all' ? 'Everyone' : r === 'creator' ? <><Icon n="person" />Creators</> : <><Icon n="building" />Brands</>}{r !== 'all' && <span>{n(r)}</span>}</button>))}
              </div>
              <label className="psearch"><Icon n="search" /><input placeholder="Search name, email or city" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
            </div>
            <div className={`pwrap${open ? ' has-panel' : ''}`}>
              {rows.length === 0
                ? <div className="pempty"><Empty art={tab === 'sent' ? 'all-caught-up' : 'no-results'} title={tab === 'sent' ? 'Nothing to verify' : 'Nobody here'} hint={tab === 'sent' ? 'Details people send for verification appear here, oldest first.' : 'People who signed up but have not sent their details yet.'}
                    action={hiddenByRole > 0 ? <button className="btn sec" onClick={() => setRole('all')}>Show {hiddenByRole} {role === 'brand' ? (hiddenByRole === 1 ? 'creator' : 'creators') : (hiddenByRole === 1 ? 'brand' : 'brands')} too</button> : undefined} /></div>
                : <div className="pgrid">{rows.map((u) => <PersonCard key={u.id} u={u} on={open === u.id} onOpen={() => setOpen(open === u.id ? null : u.id)} />)}</div>}
              {open && <PersonPanel id={open} role={openRole} onClose={close} onChanged={() => { list.reload(); close(); }} />}
            </div>
          </>); }}
      </Async>
    </Page>
  );
}
