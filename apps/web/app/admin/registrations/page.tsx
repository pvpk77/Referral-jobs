'use client';
import { safeHref } from '@/lib/safe';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Empty, Field, Modal, Page, Pill } from '@/components/ui';

interface Pending { id: string; role: 'creator' | 'brand'; email: string; displayName: string; createdAt: string; profile: Record<string, unknown> | null }

export default function Registrations() {
  const list = useApi<Pending[]>('/admin/users/pending');
  const [sel, setSel] = useState<{ u: Pending; mode: 'approve' | 'reject' } | null>(null);
  const [reason, setReason] = useState(''); const [strength, setStrength] = useState('60');
  const { run, busy } = useAction();
  const close = () => { setSel(null); setReason(''); };
  const channels = (p: Pending) => (p.profile?.channels as { platform: string; url: string; followers?: number }[] | undefined) ?? [];
  return (
    <Page title="Registrations" sub="Check each person before approving. Creators: profile and followers. Brands: identity, website and details.">
      <Async state={list}>{(rows) => rows.length === 0 ? <Card><Empty title="All caught up" hint="New registrations will appear here." /></Card> : (
        <div className="grid g2">{rows.map((u) => (
          <Card key={u.id}><div className="col">
            <div className="row"><div style={{ flex: 1 }}><h2>{u.role === 'brand' ? String(u.profile?.business_name ?? u.displayName) : u.displayName}</h2><small className="mut">{u.email} · registered {date(u.createdAt)}</small></div><Pill s={u.role} tone="info" /></div>
            {u.role === 'creator' ? (
              <div className="col" style={{ gap: 4 }}>
                <span>City: {String(u.profile?.city ?? '—')} · Niches: {((u.profile?.niches as string[]) ?? []).join(', ') || '—'}</span>
                {channels(u).length === 0 ? <span className="mut">No channel added</span> : channels(u).map((c, i) => <a key={i} href={safeHref(c.url)} target="_blank" rel="noreferrer" style={{ color: 'var(--pri)' }}>{c.platform || 'Channel'}: {c.url}{c.followers ? ` (${c.followers.toLocaleString('en-IN')} followers)` : ''}</a>)}
              </div>) : (
              <div className="col" style={{ gap: 4 }}>
                <span>Contact: {u.displayName}</span>
                {u.profile?.website ? <a href={safeHref(u.profile.website)} target="_blank" rel="noreferrer" style={{ color: 'var(--pri)' }}>{String(u.profile.website)}</a> : <span className="mut">No website</span>}
                <span>GSTIN: {String(u.profile?.gstin ?? '—')}</span>
              </div>)}
            <div className="row"><button className="btn" onClick={() => setSel({ u, mode: 'approve' })}>Approve</button><button className="btn danger" onClick={() => setSel({ u, mode: 'reject' })}>Reject</button></div>
          </div></Card>))}</div>)}
      </Async>
      {sel && (
        <Modal title={sel.mode === 'approve' ? `Approve ${sel.u.displayName}` : `Reject ${sel.u.displayName}`} onClose={close}>
          {sel.mode === 'approve' && sel.u.role === 'creator' && <Field label="Profile strength (0 to 100)" hint="Your score after checking their channels. It decides who gets suggested for tasks."><input className="in" type="number" min={0} max={100} value={strength} onChange={(e) => setStrength(e.target.value)} /></Field>}
          {sel.mode === 'reject' && <Field label="Reason" hint="Recorded in the audit log."><textarea className="in" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
          {sel.mode === 'approve' && sel.u.role === 'brand' && <p>This brand will be able to buy a plan and create campaigns.</p>}
          <div className="row"><div className="sp" /><button className="btn sec" onClick={close}>Cancel</button>
            <button className={sel.mode === 'approve' ? 'btn' : 'btn danger'} disabled={busy || (sel.mode === 'reject' && !reason.trim())} onClick={async () => {
              const ok = await run(async () => {
                await api(`/admin/users/${sel.u.id}/decision`, { body: { decision: sel.mode, reason: reason || undefined } });
                if (sel.mode === 'approve' && sel.u.role === 'creator') await api(`/admin/creators/${sel.u.id}/profile-strength`, { method: 'PUT', body: { strength: Number(strength) } });
              }, sel.mode === 'approve' ? 'Approved' : 'Rejected');
              if (ok) { close(); list.reload(); }
            }}>{sel.mode === 'approve' ? 'Approve' : 'Reject'}</button></div>
        </Modal>)}
    </Page>
  );
}
