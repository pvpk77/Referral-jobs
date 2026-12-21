'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ago, dateTime } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Avatar, Card, Empty, Field, Modal, Page, Pill, RoleBadge } from './ui';

interface Ticket { id: string; subject: string; status: string; updatedAt: string; from: string; role: string }
interface Detail { id: string; subject: string; status: string; messages: { id: number; body: string; at: string; author: string; role: string }[] }

export function SupportPage({ admin = false }: { admin?: boolean }) {
  const list = useApi<Ticket[]>('/support/tickets');
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  return (
    <Page title="Support" icon="help" tone={admin ? 'work' : undefined}
      actions={!admin && <button className="btn" onClick={() => setCreating(true)}>New ticket</button>}>
      <Card className="pad0">
        <Async state={list}>{(rows) => rows.length === 0
          ? <Empty art="all-caught-up" title="No tickets yet" hint={admin ? 'New questions will show up here.' : 'Open a ticket and our team will answer here.'} />
          : <div className="tw"><table className="tbl"><thead><tr>{admin && <th>From</th>}<th>Subject</th><th>Status</th><th>Updated</th><th /></tr></thead>
            <tbody>{rows.map((t) => (
              <tr key={t.id} className={`go${!admin && t.status === 'answered' ? ' needsyou' : ''}`} onClick={() => setOpen(t.id)}>{admin && <td><div className="ctab"><Avatar role={t.role === 'brand' ? 'brand' : 'creator'} name={t.from} size={34} /><div><b>{t.from}</b><div><RoleBadge role={t.role === 'brand' ? 'brand' : 'creator'} /></div></div></div></td>}<td className="strong">{t.subject}</td><td>{!admin && t.status === 'answered' ? <span className="pill warn">Needs your reply</span> : <Pill s={t.status} />}</td><td>{ago(t.updatedAt)}</td>
                <td className="right"><button className="btn sm sec" onClick={() => setOpen(t.id)}>Open</button></td></tr>))}</tbody></table></div>}
        </Async>
      </Card>
      {creating && <NewTicket onClose={() => setCreating(false)} onDone={() => { setCreating(false); list.reload(); }} />}
      {open && <Thread id={open} admin={admin} onClose={() => { setOpen(null); list.reload(); }} />}
    </Page>
  );
}

function NewTicket({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [subject, setSubject] = useState(''); const [body, setBody] = useState('');
  const { run, busy } = useAction();
  return (
    <Modal title="New ticket" onClose={onClose}>
      <Field label="Subject"><input className="in" value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
      <Field label="What do you need help with?"><textarea className="in" value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      <div className="row"><div className="sp" /><button className="btn sec" onClick={onClose}>Cancel</button>
        <button className="btn" disabled={busy || !subject.trim() || !body.trim()} onClick={async () => { if (await run(() => api('/support/tickets', { body: { subject, body } }), 'Ticket sent')) onDone(); }}>Send ticket</button></div>
    </Modal>
  );
}

function Thread({ id, admin, onClose }: { id: string; admin: boolean; onClose: () => void }) {
  const t = useApi<Detail>(`/support/tickets/${id}`);
  const [body, setBody] = useState('');
  const { run, busy } = useAction();
  return (
    <Modal title={t.data?.subject ?? 'Ticket'} onClose={onClose}>
      <Async state={t}>{(d) => (
        <>
          <div className="col" style={{ maxHeight: 360, overflow: 'auto', gap: 10 }}>
            {d.messages.map((m) => { const team = m.role === 'admin'; const mine = admin ? team : !team; return (
              <div key={m.id} className={`msg${mine ? ' me' : team ? ' team' : ''}`}>
                <div className="bub"><small>{team ? 'Support team' : m.author} · {dateTime(m.at)}</small><p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{m.body}</p></div>
              </div>); })}
          </div>
          {d.status !== 'closed' ? (
            <>
              <textarea className="in" placeholder="Write a reply" value={body} onChange={(e) => setBody(e.target.value)} />
              <div className="row"><button className="btn danger sm" onClick={async () => { if (await run(() => api(`/support/tickets/${id}/close`, { body: {} }), 'Ticket closed')) onClose(); }}>Close ticket</button>
                <div className="sp" /><button className="btn" disabled={busy || !body.trim()} onClick={async () => { if (await run(() => api(`/support/tickets/${id}/reply`, { body: { body } }), 'Reply sent')) { setBody(''); t.reload(); } }}>{admin ? 'Reply' : 'Send reply'}</button></div>
            </>
          ) : <div className="note info">This ticket is closed. Open a new one if you still need help.</div>}
        </>)}
      </Async>
    </Modal>
  );
}
