'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Empty, Field, Modal, Page, Pill } from '@/components/ui';

interface U { id: string; role: string; email: string; name: string; status: string; createdAt: string }

export default function People() {
  const [role, setRole] = useState('');
  const list = useApi<U[]>(`/admin/users${role ? `?role=${role}` : ''}`);
  const [sel, setSel] = useState<U | null>(null);
  const [reason, setReason] = useState('');
  const { run, busy } = useAction();
  return (
    <Page title="People" sub="Every creator and brand. Suspending signs the person out straight away.">
      <div className="seg">{[['', 'Everyone'], ['creator', 'Creators'], ['brand', 'Brands']].map(([k, l]) => <button key={k} className={role === k ? 'on' : ''} onClick={() => setRole(k)}>{l}</button>)}</div>
      <Card className="pad0"><Async state={list}>{(rows) => rows.length === 0 ? <Empty title="No one here yet" hint="People appear here after you approve their registration." /> : (
        <div className="tw"><table className="tbl"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Joined</th><th /></tr></thead><tbody>{rows.map((u) => (
          <tr key={u.id}><td className="strong">{u.name}</td><td>{u.email}</td><td>{u.role}</td><td><Pill s={u.status} /></td><td>{date(u.createdAt)}</td>
            <td className="right">{u.status === 'approved' && <button className="btn sm danger" onClick={() => { setSel(u); setReason(''); }}>Suspend</button>}
              {u.status === 'suspended' && <button className="btn sm sec" onClick={() => { setSel(u); setReason(''); }}>Restore</button>}</td></tr>))}</tbody></table></div>)}</Async></Card>
      {sel && (
        <Modal title={`${sel.status === 'suspended' ? 'Restore' : 'Suspend'} ${sel.name}`} onClose={() => setSel(null)}>
          <Field label="Reason" hint="Recorded in the audit log."><input className="in" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setSel(null)}>Cancel</button>
            <button className="btn" disabled={busy || !reason.trim()} onClick={async () => { if (await run(() => api(`/admin/users/${sel.id}/${sel.status === 'suspended' ? 'restore' : 'suspend'}`, { body: { reason } }), 'Done')) { setSel(null); list.reload(); } }}>Confirm</button></div>
        </Modal>)}
    </Page>
  );
}
