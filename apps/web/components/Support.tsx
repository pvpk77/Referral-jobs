'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ago, dateTime, ordinal } from '@/lib/format';
import { useAction, useApi, usePayoutDays } from '@/lib/hooks';
import { useMe } from './Shell';
import { Async, Avatar, Card, Empty, Field, Icon, Ico3, Modal, Page, Pill, RoleBadge, type Icon3D } from './ui';

interface Ticket { id: string; subject: string; status: string; updatedAt: string; from: string; role: string }
interface Detail { id: string; subject: string; status: string; messages: { id: number; body: string; at: string; author: string; role: string }[] }
interface Topic { k: string; title: string; note: string; art: string; fb: Icon3D; qa: [string, string][] }

function topicsFor(role: 'creator' | 'brand', days: string): Topic[] {
  if (role === 'brand') return [
    { k: 'Payments and receipts', title: 'Payments and receipts', note: 'Charges, refunds, receipts', art: 'help-payments', fb: 'coin', qa: [
      ['When am I charged for a campaign?', 'Your offer is reserved in your wallet when you send a campaign. When it ends, you are charged only for the real views delivered and the rest is free again. If we do not approve it, nothing is charged.'],
      ['Can I take unused credit back?', `Yes. Request a refund from Refunds on the ${days} of any month. The minimum is shown on that page.`],
      ['Where are my receipts?', 'Every plan purchase and top-up creates a payment receipt. You find them in Receipts, ready to print or save as PDF.'],
    ] },
    { k: 'Campaigns and creators', title: 'Campaigns and creators', note: 'Review, matching, real views', art: 'help-campaigns', fb: 'megaphone', qa: [
      ['How long does review take?', 'Usually within a day. You get a notification as soon as your campaign is approved or needs a change.'],
      ['What counts as a real view?', 'One visit per person per day, from the countries we allow. Bots, crawlers and repeat visits are filtered out and never charged.'],
      ['Can I choose the creator?', 'You can suggest up to five creators when you create a campaign or from their profile. We ask them first, and match another verified creator if they are busy.'],
    ] },
    { k: 'Account and verification', title: 'Account and verification', note: 'Verification, profile, security', art: 'help-account', fb: 'shield', qa: [
      ['How does verification work?', 'Our team checks your business name, address and website, usually within a day. You can look around while you wait.'],
      ['Why add a billing address?', 'Your business name and billing address are printed on every receipt. Add them before you pay, because receipts already issued do not change.'],
      ['How do I change my email?', 'Open a ticket from this page and our team will change it for you after a quick check.'],
    ] },
  ];
  return [
    { k: 'Payouts and earnings', title: 'Payouts and earnings', note: 'Withdrawals, UPI, bank', art: 'help-payments', fb: 'coin', qa: [
      ['When can I withdraw?', `On the ${days} of every month. Request a payout from Payouts; the minimum is shown there. We pay within a few days.`],
      ['How do I get paid?', 'By UPI or bank transfer. Save your details once in Payouts; they are encrypted and only the payments team sees them.'],
      ['How do I count views from my post?', 'Open the task, add the link to your Instagram, YouTube or other post, then send its view count with a screenshot. Our team checks it and adds it to your total.'],
    ] },
    { k: 'Tasks and views', title: 'Tasks and views', note: 'Getting tasks, sharing, real views', art: 'help-campaigns', fb: 'megaphone', qa: [
      ['How do I get tasks?', 'Our team matches campaigns to your profile, topics and audience. A complete profile with verified channels gets matched sooner.'],
      ['What counts as a real view?', 'One visit per person per day, from allowed countries. Bots and repeat visits never count.'],
      ['What if I do not reach the target?', 'You earn a share of the reward once you pass the minimum shown on the task. Below the minimum there is no reward and your reliability score drops.'],
    ] },
    { k: 'Account and score', title: 'Account and score', note: 'Reliability, profile, security', art: 'help-account', fb: 'shield', qa: [
      ['How does my reliability score move?', 'It goes up when you reach the full target, and down for partial delivery, finishing below the minimum, or invalid traffic. Higher scores get new tasks first.'],
      ['How is profile strength set?', 'Our team sets it after checking your channels, follower counts and average views. Keep them up to date.'],
      ['How do I change my email?', 'Open a ticket from this page and our team will change it for you after a quick check.'],
    ] },
  ];
}

export function SupportPage({ admin = false }: { admin?: boolean }) {
  const list = useApi<Ticket[]>('/support/tickets');
  const { me } = useMe();
  const pd = usePayoutDays();
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const [topic, setTopic] = useState<string | null>(null);
  if (admin) return <AdminSupport list={list} open={open} setOpen={setOpen} />;
  const role = me?.role === 'brand' ? 'brand' : 'creator';
  const days = `${ordinal(pd.startDay)}${pd.endDay !== pd.startDay ? ` and ${ordinal(pd.endDay)}` : ''}`;
  const topics = topicsFor(role, days);
  const cur = topics.find((t) => t.k === topic);
  const rows = list.data ?? [];
  const waiting = rows.filter((t) => t.status === 'answered').length;
  return (
    <Page title="Support" icon="help">
      <div className="dxp sp">
        <section className="sp-hero">
          <div className="sp-t">
            <small>Support</small>
            <h2>How can we help?</h2>
            <p>Find a quick answer below, or ask our team. We usually reply within a day, here and by email.</p>
            <button className="btn gold" onClick={() => setCreating('')}><Icon n="plus" />Ask our team</button>
          </div>
          <Ico3 n="support-hero" fb="plat-chat" size={170} />
        </section>

        <div className="sp-topics">{topics.map((t) => (
          <button key={t.k} type="button" className={`sp-topic${topic === t.k ? ' on' : ''}`} aria-expanded={topic === t.k} onClick={() => setTopic(topic === t.k ? null : t.k)}>
            <Ico3 n={t.art} fb={t.fb} size={52} /><span><b>{t.title}</b><small>{t.note}</small></span><Icon n="chev" />
          </button>))}</div>
        {cur && (
          <section className="dx-card sp-qa">
            <h3>{cur.title}</h3>
            {cur.qa.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            <div className="sp-qa-f"><span>Still stuck?</span><button className="btn sec sm" onClick={() => setCreating(cur.k)}>Ask about {cur.title.toLowerCase()}</button></div>
          </section>)}

        <div className="dx-h"><h2>Your tickets</h2><span>{waiting ? `${waiting} ${waiting === 1 ? 'needs' : 'need'} your reply` : rows.length ? `${rows.length} in total` : ''}</span></div>
        <Async state={list} sk="list">{(r) => r.length === 0
          ? <div className="dx-card dx-quiet"><Icon n="help" /><span>No tickets yet. Questions you send to our team appear here with their replies.</span></div>
          : <div className="dx-rows">{r.map((t) => (
            <button key={t.id} type="button" className={`dx-row sp-row${t.status === 'answered' ? ' you' : ''}`} onClick={() => setOpen(t.id)}>
              <span className={`dr-ic${t.status === 'closed' ? '' : ' ok'}`}><Icon n={t.status === 'closed' ? 'check' : t.status === 'answered' ? 'mail' : 'clock'} /></span>
              <span className="dr-t"><b>{t.subject}</b><small>{t.status === 'answered' ? 'Our team replied. Tap to read and reply.' : t.status === 'closed' ? 'Closed' : 'Waiting for our team'}, {ago(t.updatedAt)}</small></span>
              <span className="dr-r">{t.status === 'answered' ? <span className="pill warn">Needs your reply</span> : <Pill s={t.status} />}</span>
            </button>))}</div>}
        </Async>
      </div>
      {creating !== null && <NewTicket topic={creating} onClose={() => setCreating(null)} onDone={() => { setCreating(null); list.reload(); }} />}
      {open && <Thread id={open} admin={false} onClose={() => { setOpen(null); list.reload(); }} />}
    </Page>
  );
}

function AdminSupport({ list, open, setOpen }: { list: ReturnType<typeof useApi<Ticket[]>>; open: string | null; setOpen: (s: string | null) => void }) {
  return (
    <Page title="Support" icon="help" tone="work">
      <Card className="pad0">
        <Async state={list}>{(rows) => rows.length === 0
          ? <Empty art="all-caught-up" title="No tickets yet" hint="New questions will show up here." />
          : <div className="tw"><table className="tbl"><thead><tr><th>From</th><th>Subject</th><th>Status</th><th>Updated</th><th /></tr></thead>
            <tbody>{rows.map((t) => (
              <tr key={t.id} className="go" onClick={() => setOpen(t.id)}><td><div className="ctab"><Avatar role={t.role === 'brand' ? 'brand' : 'creator'} name={t.from} size={34} /><div><b>{t.from}</b><div><RoleBadge role={t.role === 'brand' ? 'brand' : 'creator'} /></div></div></div></td><td className="strong">{t.subject}</td><td><Pill s={t.status} /></td><td>{ago(t.updatedAt)}</td>
                <td className="right"><button className="btn sm sec" onClick={() => setOpen(t.id)}>Open</button></td></tr>))}</tbody></table></div>}
        </Async>
      </Card>
      {open && <Thread id={open} admin onClose={() => { setOpen(null); list.reload(); }} />}
    </Page>
  );
}

function NewTicket({ topic, onClose, onDone }: { topic: string; onClose: () => void; onDone: () => void }) {
  const [subject, setSubject] = useState(topic ? `${topic}: ` : ''); const [body, setBody] = useState('');
  const { run, busy } = useAction();
  return (
    <Modal title="Ask our team" onClose={onClose}>
      <div className="col">
        <Field label="Subject"><input className="in" autoFocus value={subject} maxLength={140} onChange={(e) => setSubject(e.target.value)} placeholder="A few words about the problem" /></Field>
        <Field label="What do you need help with?" hint="Include the campaign or task name and what you expected to happen."><textarea className="in" rows={5} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
        <div className="row"><div className="sp" /><button className="btn sec" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={busy || !subject.trim() || !body.trim()} onClick={async () => { if (await run(() => api('/support/tickets', { body: { subject, body } }), 'Sent. We will reply here and by email.')) onDone(); }}>Send</button></div>
      </div>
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
        <div className="th">
          <div className="th-list">
            {d.messages.map((m) => { const team = m.role === 'admin'; const mine = admin ? team : !team; return (
              <div key={m.id} className={`th-m${mine ? ' me' : ''}`}>
                {!mine && <span className="th-av">{team ? <Ico3 n="support-hero" fb="plat-chat" size={34} /> : <Avatar role={m.role === 'brand' ? 'brand' : 'creator'} name={m.author} size={34} />}</span>}
                <div className="th-b"><small>{team ? 'Support team' : mine ? 'You' : m.author}, {dateTime(m.at)}</small><p>{m.body}</p></div>
              </div>); })}
          </div>
          {d.status !== 'closed' ? (
            <div className="th-compose">
              <textarea className="in" rows={3} placeholder="Write a reply" value={body} onChange={(e) => setBody(e.target.value)} />
              <div className="row"><button className="linkbtn" onClick={async () => { if (await run(() => api(`/support/tickets/${id}/close`, { body: {} }), 'Ticket closed')) onClose(); }}>{admin ? 'Close ticket' : 'My problem is solved'}</button>
                <div className="sp" /><button className="btn" disabled={busy || !body.trim()} onClick={async () => { if (await run(() => api(`/support/tickets/${id}/reply`, { body: { body } }), 'Reply sent')) { setBody(''); t.reload(); } }}>Send reply</button></div>
            </div>
          ) : <div className="note info">This ticket is closed. Ask again from Support if you still need help.</div>}
        </div>)}
      </Async>
    </Modal>
  );
}
