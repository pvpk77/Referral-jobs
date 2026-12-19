'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Avatar, Card, Empty, Field, Icon, Modal, Page, Pill, RoleBadge, SubTabs } from '@/components/ui';

interface U { id: string; role: 'creator' | 'brand'; email: string; name: string; status: string; createdAt: string }

export default function People() {
  const param = useSearchParams().get('role');
  const role = param === 'creator' || param === 'brand' ? param : 'all';
  const list = useApi<U[]>('/admin/users');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<U | null>(null);
  const [reason, setReason] = useState('');
  const { run, busy } = useAction();
  const title = role === 'creator' ? 'Creators' : role === 'brand' ? 'Brands' : 'Creators and brands';
  return (
    <Page title={title} icon={role === 'brand' ? 'building' : 'person'} tone={role === 'all' ? undefined : role}
      sub={role === 'brand' ? 'Businesses that pay for views. Suspending a brand signs them out straight away and blocks new campaigns.' : role === 'creator' ? 'People who deliver views and get paid. Suspending a creator signs them out and stops new tasks.' : 'Everyone you have approved. Suspending signs the person out straight away.'}>
      <Async state={list}>{(all) => {
        const nC = all.filter((u) => u.role === 'creator').length, nB = all.length - nC;
        const needle = q.trim().toLowerCase();
        const rows = all.filter((u) => (role === 'all' || u.role === role) && (!needle || `${u.name} ${u.email}`.toLowerCase().includes(needle)));
        return (
          <>
            <div className="row wrap" style={{ justifyContent: 'space-between' }}>
              <SubTabs label="Filter people" items={[
                { href: '/admin/users?role=all', label: 'Everyone', count: all.length, icon: 'users', on: role === 'all' },
                { href: '/admin/users?role=creator', label: 'Creators', count: nC, tone: 'creator', icon: 'person', on: role === 'creator' },
                { href: '/admin/users?role=brand', label: 'Brands', count: nB, tone: 'brand', icon: 'building', on: role === 'brand' },
              ]} />
              <label className="row search" style={{ position: 'relative', flex: 1 }}>
                <span style={{ position: 'absolute', left: 12, top: 11, color: 'var(--mut)' }}><Icon n="search" /></span>
                <input className="in" style={{ paddingLeft: 40 }} placeholder="Search by name or email" aria-label="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
            </div>
            <Card className="pad0">{rows.length === 0 ? <Empty title={needle ? 'No one matches that search' : 'No one here yet'} hint={needle ? 'Check the spelling or clear the search.' : 'People appear here after you approve their registration.'} /> : (
              <div className="tw"><table className="tbl"><thead><tr><th>Who</th><th>Type</th><th>Email</th><th>Status</th><th>Joined</th><th /></tr></thead><tbody>{rows.map((u) => (
                <tr key={u.id}>
                  <td><div className="ctab"><Avatar role={u.role} name={u.name} size={38} /><b>{u.name}</b></div></td>
                  <td><RoleBadge role={u.role} /></td><td>{u.email}</td><td><Pill s={u.status} /></td><td>{date(u.createdAt)}</td>
                  <td className="right">{u.status === 'approved' && <button className="btn sm danger" onClick={() => { setSel(u); setReason(''); }}>Suspend</button>}
                    {u.status === 'suspended' && <button className="btn sm sec" onClick={() => { setSel(u); setReason(''); }}>Restore</button>}</td></tr>))}</tbody></table></div>)}</Card>
          </>);
      }}</Async>
      {sel && (
        <Modal title={`${sel.status === 'suspended' ? 'Restore' : 'Suspend'} ${sel.name}`} onClose={() => setSel(null)}>
          <div className="ctab"><Avatar role={sel.role} name={sel.name} size={44} /><div><b>{sel.name}</b><RoleBadge role={sel.role} /></div></div>
          <Field label="Reason" hint="Recorded in the audit log."><input className="in" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setSel(null)}>Cancel</button>
            <button className="btn" disabled={busy || !reason.trim()} onClick={async () => { if (await run(() => api(`/admin/users/${sel.id}/${sel.status === 'suspended' ? 'restore' : 'suspend'}`, { body: { reason } }), 'Done')) { setSel(null); list.reload(); } }}>Confirm</button></div>
        </Modal>)}
    </Page>
  );
}
