'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { safeHref } from '@/lib/safe';
import { Async, Avatar, Card, Empty, Field, Icon, Modal, Page, RoleBadge, SubTabs } from '@/components/ui';

interface Pending { id: string; role: 'creator' | 'brand'; email: string; displayName: string; createdAt: string; profile: Record<string, unknown> | null }
type Channel = { platform: string; url: string; followers?: number };

const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

const CHECKS = {
  creator: ['Open the channel link. Does the account exist and look active?', 'Do the follower numbers look realistic for the content?', 'Does what they post match the niches they picked?'],
  brand: ['Open the website. Does it load and match the business name?', 'Does the business look real: contact details, products, GSTIN?', 'Is the promotion allowed? No prohibited or misleading offers.'],
};

export default function Registrations() {
  const kindParam = useSearchParams().get('kind');
  const kind = kindParam === 'creator' || kindParam === 'brand' ? kindParam : 'all';
  const list = useApi<Pending[]>('/admin/users/pending');
  const [sel, setSel] = useState<{ u: Pending; mode: 'approve' | 'reject' } | null>(null);
  const [reason, setReason] = useState(''); const [strength, setStrength] = useState('60');
  const { run, busy } = useAction();
  const close = () => { setSel(null); setReason(''); };
  const channels = (p: Pending) => (p.profile?.channels as Channel[] | undefined) ?? [];
  const nameOf = (u: Pending) => (u.role === 'brand' ? String(u.profile?.business_name ?? u.displayName) : u.displayName);

  return (
    <Page title="Registrations" icon="inbox" sub="Every new account waits here until you check it. Open their links, then approve or reject.">
      <Async state={list}>{(all) => {
        const nC = all.filter((u) => u.role === 'creator').length, nB = all.filter((u) => u.role === 'brand').length;
        const rows = all.filter((u) => kind === 'all' || u.role === kind);
        return (
          <>
            <SubTabs label="Filter registrations" items={[
              { href: '/admin/registrations?kind=all', label: 'All waiting', count: all.length, icon: 'inbox', on: kind === 'all' },
              { href: '/admin/registrations?kind=creator', label: 'Creators', count: nC, tone: 'creator', icon: 'person', on: kind === 'creator' },
              { href: '/admin/registrations?kind=brand', label: 'Brands', count: nB, tone: 'brand', icon: 'building', on: kind === 'brand' },
            ]} />
            {kind === 'all' && all.length > 0 && <div className="tip"><Icon n="flag" /><span><b>Creators</b> (violet circles) deliver the views and get paid. <b>Brands</b> (blue squares) pay for the views. Each card tells you what to check.</span></div>}
            {rows.length === 0 ? (
              <Card><Empty title={all.length === 0 ? 'All caught up' : `No ${kind} registrations waiting`} hint={all.length === 0 ? 'New registrations will appear here the moment someone signs up.' : 'Try another tab to see the rest.'} /></Card>
            ) : (
              <div className="cardlist">{rows.map((u) => (
                <section key={u.id} className={`card rcard r-${u.role}`} aria-label={`${u.role} application: ${nameOf(u)}`}>
                  <div className="rc-h">
                    <Avatar role={u.role} name={nameOf(u)} size={48} />
                    <div style={{ flex: 1, minWidth: 0 }}><h2>{nameOf(u)}</h2><small className="mut">{u.email} · applied {date(u.createdAt)}</small></div>
                    <RoleBadge role={u.role} />
                  </div>
                  <div className="rc-b">
                    {u.role === 'creator' ? (
                      <div className="kv">
                        <div><Icon n="pin" /><span><small>City</small>{String(u.profile?.city ?? '—')}</span></div>
                        <div><Icon n="tag" /><span><small>Posts about</small>{((u.profile?.niches as string[]) ?? []).join(', ') || '—'}</span></div>
                        {channels(u).length === 0 ? <div><Icon n="link" /><span><small>Channel</small><span className="mut">None added. Ask them for one before approving.</span></span></div> : channels(u).map((c, i) => (
                          <div key={i}><Icon n="link" /><span><small>{c.platform && c.platform !== 'Other' ? c.platform : hostOf(c.url)}{c.followers ? ` · ${c.followers.toLocaleString('en-IN')} followers` : ''}</small><a href={safeHref(c.url)} target="_blank" rel="noreferrer">{c.url}</a></span></div>))}
                      </div>
                    ) : (
                      <div className="kv">
                        <div><Icon n="person" /><span><small>Contact person</small>{u.displayName}</span></div>
                        <div><Icon n="globe" /><span><small>Website</small>{u.profile?.website ? <a href={safeHref(u.profile.website)} target="_blank" rel="noreferrer">{String(u.profile.website)}</a> : <span className="mut">None given. Ask for one before approving.</span>}</span></div>
                        <div><Icon n="idcard" /><span><small>GSTIN</small>{u.profile?.gstin ? String(u.profile.gstin) : <span className="mut">Not given (optional)</span>}</span></div>
                        <div><Icon n="layers" /><span><small>Business type</small>{String(u.profile?.business_type ?? '—')}</span></div>
                      </div>
                    )}
                    <div className="chk">
                      <h3>{u.role === 'creator' ? 'Check before approving this creator' : 'Check before approving this brand'}</h3>
                      <ul>{CHECKS[u.role].map((t) => <li key={t}><Icon n="check" />{t}</li>)}</ul>
                    </div>
                  </div>
                  <div className="rc-f">
                    <button className="btn" onClick={() => setSel({ u, mode: 'approve' })}><Icon n="check" />Approve {u.role}</button>
                    <button className="btn danger" onClick={() => setSel({ u, mode: 'reject' })}>Reject</button>
                    <span className="mut" style={{ fontSize: 13.5 }}>{u.role === 'creator' ? 'Approving lets them receive tasks.' : 'Approving lets them buy a plan and run campaigns.'}</span>
                  </div>
                </section>))}
              </div>)}
          </>);
      }}</Async>
      {sel && (
        <Modal title={sel.mode === 'approve' ? `Approve ${nameOf(sel.u)}` : `Reject ${nameOf(sel.u)}`} onClose={close}>
          <div className="ctab"><Avatar role={sel.u.role} name={nameOf(sel.u)} size={44} /><div><b>{nameOf(sel.u)}</b><RoleBadge role={sel.u.role} /></div></div>
          {sel.mode === 'approve' && sel.u.role === 'creator' && <Field label="Profile strength (0 to 100)" hint="Your score after checking their channels. It decides who gets suggested for tasks."><input className="in" type="number" min={0} max={100} value={strength} onChange={(e) => setStrength(e.target.value)} /></Field>}
          {sel.mode === 'reject' && <Field label="Reason" hint="Recorded in the audit log."><textarea className="in" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
          {sel.mode === 'approve' && sel.u.role === 'brand' && <p>This brand will be able to buy a plan and create campaigns.</p>}
          <div className="row"><div className="sp" /><button className="btn sec" onClick={close}>Cancel</button>
            <button className={sel.mode === 'approve' ? 'btn' : 'btn danger'} disabled={busy || (sel.mode === 'reject' && !reason.trim())} onClick={async () => {
              const ok = await run(async () => {
                await api(`/admin/users/${sel.u.id}/decision`, { body: { decision: sel.mode, reason: reason || undefined } });
                if (sel.mode === 'approve' && sel.u.role === 'creator') await api(`/admin/creators/${sel.u.id}/profile-strength`, { method: 'PUT', body: { strength: Number(strength) } });
              }, sel.mode === 'approve' ? `${nameOf(sel.u)} approved` : `${nameOf(sel.u)} rejected`);
              if (ok) { close(); list.reload(); }
            }}>{sel.mode === 'approve' ? 'Approve' : 'Reject'}</button></div>
        </Modal>)}
    </Page>
  );
}
