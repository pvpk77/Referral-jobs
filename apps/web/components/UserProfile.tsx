'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ago, date, dateTime, inr, num } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { safeHref } from '@/lib/safe';
import { Async, Avatar, Card, Empty, Field, Icon, Pill, Progress, RoleBadge, Stat, Meter } from './ui';
import { Back, DecisionModal, describeAction, Kv, SuspendModal } from './adminbits';

type Channel = { platform?: string; url: string; followers?: number };
type Payout = null | { method: 'upi'; upiId: string } | { method: 'bank'; accountName: string; accountNumber: string; ifsc: string; bankName?: string };
interface Common { user: { id: string; role: 'creator' | 'brand'; status: string; email: string; phone: string | null; name: string; createdAt: string; lastLogin: string | null; termsAcceptedAt: string | null };
  payout: Payout; requests: { id: string; amountPaise: number; status: string; at: string; paidAt: string | null; reference: string | null }[]; tickets: { id: string; subject: string; status: string; updatedAt: string }[]; history: { id: number; action: string; reason: string | null; at: string; actor: string | null }[] }
interface CreatorD extends Common { kind: 'creator'; profile: { city: string | null; languages: string[]; niches: string[]; channels: Channel[]; avgViews: number | null; notes: string | null; strength: number; reliability: number; hasPan: boolean };
  money: { walletPaise: number; inPayoutPaise: number; earnedPaise: number; paidPaise: number }; claims: { approved: number; rejected: number; pending: number };
  work: { id: string; title: string; brand: string | null; status: string; viewsTarget: number; eligibleViews: number; rewardPaise: number; deadlineAt: string }[] }
interface BrandD extends Common { kind: 'brand'; profile: { businessName: string; businessType: string | null; contact: string; website: string | null; gstin: string | null; address: string | null };
  plan: null | { name: string; expiresAt: string; used: number; limit: number | null }; money: { walletPaise: number; heldPaise: number; spentPaise: number };
  work: { id: string; title: string; status: string; budgetPaise: number; viewsTarget: number; eligibleViews: number; taskStatus: string | null; creator: string | null; createdAt: string }[] }

const payoutText = (p: Payout) => !p ? null : p.method === 'upi' ? `UPI ${p.upiId}` : `${p.accountName}, ${p.accountNumber}, ${p.ifsc}${p.bankName ? `, ${p.bankName}` : ''}`;

export function UserProfile({ id, role }: { id: string; role: 'creator' | 'brand' }) {
  const d = useApi<CreatorD | BrandD>(`/admin/users/${id}`);
  const [act, setAct] = useState<null | 'approve' | 'reject' | 'suspend' | 'restore'>(null);
  const [strength, setStrength] = useState<string | null>(null);
  const { run, busy } = useAction();
  return (
    <div className="page">
      <Back href={role === 'brand' ? '/admin/brands' : '/admin/creators'} label={role === 'brand' ? 'Brands' : 'Creators'} />
      <Async state={d}>{(x) => {
        const u = x.user; const who = { id: u.id, role: u.role, name: x.kind === 'brand' ? x.profile.businessName : u.name };
        return (
          <>
            <section className="card hero" style={{ background: 'linear-gradient(100deg,#fff 40%,' + (x.kind === 'creator' ? 'var(--cr-t)' : 'var(--br-t)') + ')', color: 'var(--ink)' }}>
              <div className="prof">
                <Avatar role={u.role} name={who.name} size={72} />
                <div style={{ flex: 1, minWidth: 220 }}>
                  <h1>{who.name}</h1>
                  <div className="row wrap" style={{ gap: 10, marginTop: 6 }}><RoleBadge role={u.role} /><Pill s={u.status} /><span className="mut">Joined {date(u.createdAt)}</span>{u.lastLogin && <span className="mut">Last sign-in {ago(u.lastLogin)}</span>}</div>
                  <div className="facts" style={{ marginTop: 10 }}>
                    {x.kind === 'brand' && <span><Icon n="person" /> {x.profile.contact}</span>}
                    <span><Icon n="mail" /> <a href={`mailto:${u.email}`}>{u.email}</a></span>{u.phone && <span><Icon n="phone" /> {u.phone}</span>}
                  </div>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  {u.status === 'pending' && <><button className="btn" onClick={() => setAct('approve')}><Icon n="check" />Approve</button><button className="btn danger" onClick={() => setAct('reject')}>Reject</button></>}
                  {u.status === 'approved' && <button className="btn danger" onClick={() => setAct('suspend')}>Suspend</button>}
                  {u.status === 'suspended' && <button className="btn" onClick={() => setAct('restore')}>Restore</button>}
                </div>
              </div>
            </section>

            {x.kind === 'creator' ? (
              <div className="grid g4 strip">
                <Stat tone="creator" icon="wallet" label="In wallet" value={inr(x.money.walletPaise)} note={`${inr(x.money.inPayoutPaise)} in a payout request`} />
                <Stat tone="money" icon="bank" label="Paid out so far" value={inr(x.money.paidPaise)} note={`${inr(x.money.earnedPaise)} earned in total`} />
                <Stat tone="work" icon="shield" label="Claims" value={`${x.claims.approved} approved`} note={`${x.claims.rejected} rejected, ${x.claims.pending} waiting`} />
                <Stat tone="creator" icon="star" label="Reliability" value={<>{x.profile.reliability}<span className="of">/100</span></>} note={<span className="meters"><Meter pct={x.profile.reliability} /><span>Profile strength {x.profile.strength}/100</span><Meter pct={x.profile.strength} /></span>} />
              </div>
            ) : (
              <div className="grid g4 strip">
                <Stat tone="brand" icon="wallet" label="Wallet" value={inr(x.money.walletPaise + x.money.heldPaise)} note={`${inr(x.money.heldPaise)} reserved, ${inr(x.money.walletPaise)} free`} />
                <Stat tone="money" icon="bank" label="Spent on delivered views" value={inr(x.money.spentPaise)} />
                <Stat tone="work" icon="layers" label="Plan" value={x.plan?.name ?? 'None'} note={x.plan ? `Valid until ${date(x.plan.expiresAt)}. ${x.plan.used} of ${x.plan.limit ?? 'unlimited'} campaigns used` : 'Has not bought a plan'} />
                <Stat tone="brand" icon="megaphone" label="Campaigns" value={num(x.work.length)} note={`${x.work.filter((w) => ['live', 'approved'].includes(w.status)).length} running`} />
              </div>
            )}

            <div className="two">
              <div className="col">
                <Card title={x.kind === 'creator' ? 'Profile' : 'Business'}>
                  {x.kind === 'creator' ? (
                    <div className="col" style={{ gap: 16 }}>
                      <div className="kv2">
                        <div><small>City</small><b>{x.profile.city ?? '—'}</b></div>
                        <div><small>Languages</small><b>{x.profile.languages.join(', ') || '—'}</b></div>
                        <div><small>Average views per post</small><b>{x.profile.avgViews ? num(x.profile.avgViews) : '—'}</b></div>
                        <div><small>PAN</small><b>{x.profile.hasPan ? 'Provided' : 'Not provided'}</b></div>
                      </div>
                      <div><small className="mut">Posts about</small><div className="chips" style={{ marginTop: 6 }}>{x.profile.niches.length ? x.profile.niches.map((n) => <span key={n} className="chip">{n}</span>) : <span className="mut">—</span>}</div></div>
                      <div><small className="mut">Channels</small>
                        <div className="kv" style={{ marginTop: 6 }}>{x.profile.channels.length === 0 ? <span className="mut">None added</span> : x.profile.channels.map((c, i) => (
                          <Kv key={i} icon="link" label={`${c.platform ?? 'Channel'}${c.followers ? `, ${c.followers.toLocaleString('en-IN')} followers` : ''}`}><a href={safeHref(c.url)} target="_blank" rel="noreferrer">{c.url}</a></Kv>))}</div></div>
                      {x.profile.notes && <div><small className="mut">Audience notes</small><p style={{ margin: '4px 0 0' }}>{x.profile.notes}</p></div>}
                      {u.status === 'approved' && (
                        <div className="row wrap" style={{ gap: 10, alignItems: 'flex-end' }}>
                          <Field label="Profile strength (0 to 100)"><input className="in" style={{ width: 120 }} type="number" min={0} max={100} value={strength ?? String(x.profile.strength)} onChange={(e) => setStrength(e.target.value)} /></Field>
                          <button className="btn sec" disabled={busy || strength === null} onClick={async () => { if (await run(() => api(`/admin/creators/${u.id}/profile-strength`, { method: 'PUT', body: { strength: Number(strength) } }), 'Saved')) { setStrength(null); d.reload(); } }}>Save</button>
                        </div>)}
                    </div>
                  ) : (
                    <div className="kv2">
                      <div><small>Business name</small><b>{x.profile.businessName}</b></div>
                      <div><small>Type</small><b>{x.profile.businessType ?? '—'}</b></div>
                      <div><small>Website</small><b>{x.profile.website ? <a href={safeHref(x.profile.website)} target="_blank" rel="noreferrer">{x.profile.website}</a> : '—'}</b></div>
                      <div><small>GSTIN</small><b>{x.profile.gstin ?? '—'}</b></div>
                      <div style={{ gridColumn: '1 / -1' }}><small>Address</small><b>{x.profile.address ?? '—'}</b></div>
                    </div>)}
                </Card>
                <Card title={x.kind === 'creator' ? 'Tasks' : 'Campaigns'} className="pad0">
                  {x.work.length === 0 ? <Empty title={x.kind === 'creator' ? 'No tasks yet' : 'No campaigns yet'} /> : (
                    <div className="tw"><table className="tbl">
                      <thead><tr><th>{x.kind === 'creator' ? 'Task' : 'Campaign'}</th><th>Progress</th><th>{x.kind === 'creator' ? 'Reward' : 'Budget'}</th><th>Status</th></tr></thead>
                      <tbody>{x.work.map((w) => (
                        <tr key={w.id}>
                          <td><b>{w.title}</b><small className="mut" style={{ display: 'block' }}>{x.kind === 'creator' ? (w as CreatorD['work'][number]).brand ?? '' : (w as BrandD['work'][number]).creator ? `Creator: ${(w as BrandD['work'][number]).creator}` : 'No creator yet'}</small></td>
                          <td style={{ minWidth: 150 }}><Progress pct={Math.min(100, (w.eligibleViews / Math.max(1, w.viewsTarget)) * 100)} /><small className="mut">{num(w.eligibleViews)} of {num(w.viewsTarget)}</small></td>
                          <td className="strong">{inr(x.kind === 'creator' ? (w as CreatorD['work'][number]).rewardPaise : (w as BrandD['work'][number]).budgetPaise)}</td>
                          <td><Pill s={x.kind === 'brand' ? ((w as BrandD['work'][number]).taskStatus ?? w.status) : w.status} /></td>
                        </tr>))}</tbody></table></div>)}
                </Card>
              </div>
              <div className="col">
                <Card title={x.kind === 'creator' ? 'Payout details' : 'Refund details'}>
                  {x.payout ? <div className="row" style={{ gap: 10 }}><Icon n="bank" /><b>{payoutText(x.payout)}</b></div> : <p className="mut" style={{ margin: 0 }}>Not added yet.</p>}
                </Card>
                <Card title={x.kind === 'creator' ? 'Payout requests' : 'Refund requests'} className="pad0">
                  {x.requests.length === 0 ? <Empty title="None" /> : <div className="feed" style={{ padding: '0 18px' }}>{x.requests.map((r) => (
                    <div key={r.id} className="fi"><div style={{ flex: 1 }}><b>{inr(r.amountPaise)}</b><small style={{ display: 'block' }}>{dateTime(r.at)}{r.reference ? `, ref ${r.reference}` : ''}</small></div><Pill s={r.status} /></div>))}</div>}
                </Card>
                <Card title="Support tickets" className="pad0">
                  {x.tickets.length === 0 ? <Empty title="None" /> : <div className="feed" style={{ padding: '0 18px' }}>{x.tickets.map((t) => (
                    <div key={t.id} className="fi"><div style={{ flex: 1 }}><Link href="/admin/support" className="strong">{t.subject}</Link><small style={{ display: 'block' }}>{ago(t.updatedAt)}</small></div><Pill s={t.status} /></div>))}</div>}
                </Card>
                <Card title="History">
                  {x.history.length === 0 ? <p className="mut" style={{ margin: 0 }}>Nothing recorded.</p> : <div className="feed">{x.history.map((h) => { const a = describeAction(h.action); return (
                    <div key={h.id} className="fi"><span className={`ic2 ac-${a.icon}`}><Icon n={a.icon} /></span><div><div><b>{h.actor ?? 'System'}</b> {a.verb}</div>{h.reason && <q>{h.reason}</q>}<small>{dateTime(h.at)}</small></div></div>); })}</div>}
                </Card>
              </div>
            </div>
            {act && (act === 'approve' || act === 'reject') && <DecisionModal who={who} mode={act} onClose={() => setAct(null)} onDone={d.reload} />}
            {act && (act === 'suspend' || act === 'restore') && <SuspendModal who={who} restore={act === 'restore'} onClose={() => setAct(null)} onDone={d.reload} />}
          </>); }}
      </Async>
    </div>
  );
}
