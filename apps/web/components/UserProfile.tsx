'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ago, date, dateTime, inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Avatar, Card, Icon, Pill, Progress, RoleBadge } from './ui';
import { Back, describeAction } from './adminbits';
import { Channels, Facts, Metrics, ReviewBox, displayName, payoutText, useDecisions, type BrandD, type CreatorD, type Detail } from './people';

export function UserProfile({ id, role }: { id: string; role: 'creator' | 'brand' }) {
  const d = useApi<Detail>(`/admin/users/${id}`);
  const [strength, setStrength] = useState<string | null>(null);
  const { run, busy } = useAction();
  const { setAct, modal } = useDecisions(d.data, d.reload);
  return (
    <div className="page">
      <Back href={role === 'brand' ? '/admin/brands' : '/admin/creators'} label={role === 'brand' ? 'Brands' : 'Creators'} />
      <Async state={d} sk="detail">{(x) => {
        const u = x.user; const name = displayName(x);
        return (
          <>
            <section className={`uhero t-${u.role}`}>
              <div className="uh-cover isl" aria-hidden="true" />
              <div className="uh-row">
                <Avatar role={u.role} name={name} size={112} src={u.avatarUrl} />
                <div className="uh-id">
                  <h1>{name}</h1>
                  <div className="row wrap" style={{ gap: 8 }}><RoleBadge role={u.role} /><Pill s={u.status} />
                    <span className="mut">{x.kind === 'creator' && x.profile.city ? `${x.profile.city}, ` : ''}joined {date(u.createdAt)}{u.lastLogin ? `, active ${ago(u.lastLogin)}` : ''}</span></div>
                  <div className="uh-contact">
                    <a href={`mailto:${u.email}`}><Icon n="mail" />{u.email}</a>
                    {u.phone && <a href={`tel:${u.phone}`}><Icon n="phone" />{u.phone}</a>}
                  </div>
                </div>
                <div className="uh-act">
                  {u.status === 'approved' && <button className="btn sec dangertext" onClick={() => setAct('suspend')}>Suspend</button>}
                </div>
              </div>
            </section>

            <ReviewBox x={x} onAct={setAct} />
            <Metrics x={x} />

            <div className="two">
              <div className="col">
                {x.kind === 'creator' ? (
                  <Card title="About">
                    <div className="col" style={{ gap: 18 }}>
                      <div><h3 className="lbl">Posts about</h3><div className="tags">{x.profile.niches.length ? x.profile.niches.map((n) => <span key={n} className="tg">{n}</span>) : <span className="nil">No topics yet</span>}</div></div>
                      <div><h3 className="lbl">Channels</h3><Channels list={x.profile.channels} /></div>
                      {x.profile.notes && <div><h3 className="lbl">Audience</h3><p className="quote">{x.profile.notes}</p></div>}
                      <Facts x={x} />
                      {u.status === 'approved' && (
                        <div className="strength">
                          <div><b>Profile strength</b><small>Used to rank this creator for new tasks</small></div>
                          <input type="range" min={0} max={100} step={5} value={strength ?? String(x.profile.strength)} onChange={(e) => setStrength(e.target.value)} aria-label="Profile strength" />
                          <span className="sv">{strength ?? x.profile.strength}</span>
                          <button className="btn sec" disabled={busy || strength === null} onClick={async () => { if (await run(() => api(`/admin/creators/${u.id}/profile-strength`, { method: 'PUT', body: { strength: Number(strength) } }), 'Saved')) { setStrength(null); d.reload(); } }}>Save</button>
                        </div>)}
                    </div>
                  </Card>
                ) : <Card title="Business"><Facts x={x} /></Card>}

                <Card title={x.kind === 'creator' ? `Tasks (${x.work.length})` : `Campaigns (${x.work.length})`} className="pad0">
                  {x.work.length === 0 ? <p className="nil pad">{x.kind === 'creator' ? 'No tasks yet' : 'No campaigns yet'}</p> : (
                    <div className="worklist">{x.work.map((w) => {
                      const pct = Math.min(100, (w.eligibleViews / Math.max(1, w.viewsTarget)) * 100);
                      const sub = x.kind === 'creator' ? (w as CreatorD['work'][number]).brand ?? '' : (w as BrandD['work'][number]).creator ? `With ${(w as BrandD['work'][number]).creator}` : 'No creator yet';
                      return (
                        <div key={w.id} className="wl">
                          <div className="wl-t"><b>{w.title}</b><small>{sub}</small></div>
                          <div className="wl-p"><Progress pct={pct} /><small>{num(w.eligibleViews)} of {num(w.viewsTarget)} views</small></div>
                          <div className="wl-m"><b>{inr(x.kind === 'creator' ? (w as CreatorD['work'][number]).rewardPaise : (w as BrandD['work'][number]).budgetPaise)}</b><Pill s={x.kind === 'brand' ? ((w as BrandD['work'][number]).taskStatus ?? w.status) : w.status} /></div>
                        </div>); })}</div>)}
                </Card>
              </div>

              <div className="col">
                <Card title={x.kind === 'creator' ? 'Payouts' : 'Refunds'}>
                  <div className="col" style={{ gap: 12 }}>
                    {x.kind === 'creator' ? (
                      <div className="moneyrow"><div><small>In wallet</small><b>{inr(x.money.walletPaise)}</b></div><div><small>Requested</small><b>{inr(x.money.inPayoutPaise)}</b></div><div><small>Paid out</small><b>{inr(x.money.paidPaise)}</b></div></div>
                    ) : (
                      <div className="moneyrow"><div><small>Free</small><b>{inr(x.money.walletPaise)}</b></div><div><small>Reserved</small><b>{inr(x.money.heldPaise)}</b></div><div><small>Plan</small><b>{x.plan ? `${x.plan.used}/${x.plan.limit ?? '∞'}` : 'None'}</b></div></div>
                    )}
                    <p className="pp-line"><Icon n="bank" />{payoutText(x.payout) ?? <span className="nil">No {x.kind === 'creator' ? 'payout' : 'refund'} details yet</span>}</p>
                    {x.requests.length > 0 && <div className="mini">{x.requests.map((r) => (
                      <div key={r.id} className="mi"><span><b>{inr(r.amountPaise)}</b><small>{dateTime(r.at)}{r.reference ? `, ref ${r.reference}` : ''}</small></span><Pill s={r.status} /></div>))}</div>}
                    {x.kind === 'creator' && <small className="mut">Claims: {x.claims.approved} approved, {x.claims.pending} waiting, {x.claims.rejected} rejected</small>}
                  </div>
                </Card>
                <Card title="Support">
                  {x.tickets.length === 0 ? <p className="nil">No tickets</p> : <div className="mini">{x.tickets.map((t) => (
                    <div key={t.id} className="mi"><span><Link href="/admin/support" className="strong">{t.subject}</Link><small>{ago(t.updatedAt)}</small></span><Pill s={t.status} /></div>))}</div>}
                </Card>
                <Card title="History">
                  {x.history.length === 0 ? <p className="nil">Nothing recorded</p> : <div className="tline">{x.history.map((h) => { const a = describeAction(h.action); return (
                    <div key={h.id} className="tl"><span className={`ic2 ac-${a.icon}`}><Icon n={a.icon} /></span><div><div><b>{h.actor ?? 'System'}</b> {a.verb}</div>{h.reason && <q>{h.reason}</q>}<small>{dateTime(h.at)}</small></div></div>); })}</div>}
                </Card>
              </div>
            </div>
            {modal}
          </>); }}
      </Async>
    </div>
  );
}
