'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ago } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { safeHref } from '@/lib/safe';
import { Async, Card, Empty, Icon, Page } from '@/components/ui';
import { DecisionModal, PersonLink, profileHref, type PersonRef } from '@/components/adminbits';

interface Pending { id: string; role: 'creator' | 'brand'; email: string; displayName: string; createdAt: string; profile: Record<string, unknown> | null }
type Channel = { platform: string; url: string; followers?: number };
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

export default function Registrations() {
  const list = useApi<Pending[]>('/admin/users/pending');
  const [sel, setSel] = useState<{ who: PersonRef; mode: 'approve' | 'reject' } | null>(null);
  const nameOf = (u: Pending) => (u.role === 'brand' ? String(u.profile?.business_name ?? u.displayName) : u.displayName);
  const pick = (u: Pending, mode: 'approve' | 'reject') => setSel({ who: { id: u.id, role: u.role, name: nameOf(u) }, mode });
  return (
    <Page title="Registrations" icon="inbox">
      <Async state={list}>{(rows) => rows.length === 0 ? <Card><Empty title="All caught up" hint="New registrations appear here." /></Card> : (
        <div className="cardlist">{rows.map((u) => {
          const ch = (u.profile?.channels as Channel[] | undefined) ?? [];
          return (
            <section key={u.id} className={`card rcard r-${u.role} rrow`} aria-label={`${u.role} application: ${nameOf(u)}`}>
              <div className="who"><PersonLink id={u.id} role={u.role} name={nameOf(u)} badge size={48} sub={`${u.email}, applied ${ago(u.createdAt)}`} /></div>
              <div className="facts" style={{ flex: '2 1 320px' }}>
                {u.role === 'creator' ? (
                  <>
                    {!!u.profile?.city && <span><Icon n="pin" /> <b>{String(u.profile.city)}</b></span>}
                    {((u.profile?.niches as string[]) ?? []).length > 0 && <span><Icon n="tag" /> {((u.profile?.niches as string[]) ?? []).join(', ')}</span>}
                    {ch.length === 0 ? <span className="err">No channel added</span> : ch.map((c, i) => <span key={i}><Icon n="link" /> <a href={safeHref(c.url)} target="_blank" rel="noreferrer">{c.platform && c.platform !== 'Other' ? c.platform : hostOf(c.url)}</a>{c.followers ? <b> {c.followers.toLocaleString('en-IN')}</b> : null}</span>)}
                  </>
                ) : (
                  <>
                    {u.profile?.website ? <span><Icon n="globe" /> <a href={safeHref(u.profile.website)} target="_blank" rel="noreferrer">{hostOf(String(u.profile.website))}</a></span> : <span className="err">No website</span>}
                    {!!u.profile?.gstin && <span><Icon n="idcard" /> <b>{String(u.profile.gstin)}</b></span>}
                    {!!u.profile?.business_type && <span><Icon n="layers" /> {String(u.profile.business_type)}</span>}
                    <span><Icon n="person" /> {u.displayName}</span>
                  </>)}
              </div>
              <div className="row" style={{ gap: 8 }}>
                <Link className="btn sec" href={profileHref(u.role, u.id)}>View profile</Link>
                <button className="btn" onClick={() => pick(u, 'approve')}><Icon n="check" />Approve</button>
                <button className="btn danger" onClick={() => pick(u, 'reject')}>Reject</button>
              </div>
            </section>); })}
        </div>)}
      </Async>
      {sel && <DecisionModal who={sel.who} mode={sel.mode} onClose={() => setSel(null)} onDone={list.reload} />}
    </Page>
  );
}
