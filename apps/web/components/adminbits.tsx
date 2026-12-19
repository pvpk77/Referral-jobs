'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { inr } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { Avatar, Field, Icon, Modal, RoleBadge } from './ui';

export const profileHref = (role: string, id: string) => `/admin/${role === 'brand' ? 'brands' : 'creators'}/${id}`;

/** A person or business, shown the same way everywhere: avatar, name, and a link to the full profile. */
export function PersonLink({ id, role, name, sub, size = 36, badge }: { id: string | null; role: 'creator' | 'brand'; name: string; sub?: ReactNode; size?: number; badge?: boolean }) {
  const inner = (
    <>
      <Avatar role={role} name={name} size={size} />
      <span style={{ minWidth: 0 }}><b className="pl-n">{name}</b>{badge && <> <RoleBadge role={role} /></>}{sub && <small className="mut" style={{ display: 'block' }}>{sub}</small>}</span>
    </>
  );
  return id ? <Link href={profileHref(role, id)} className="pl">{inner}</Link> : <span className="pl">{inner}</span>;
}

export const Back = ({ href, label }: { href: string; label: string }) => <Link href={href} className="back"><Icon n="chev" />{label}</Link>;

/** Replaces the browser's confirm box with a dialog that says exactly what will happen. */
export function Confirm({ title, children, confirm, danger, busy, onYes, onClose }: { title: string; children: ReactNode; confirm: string; danger?: boolean; busy?: boolean; onYes: () => void; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose}>
      {children}
      <div className="row"><div className="sp" /><button className="btn sec" onClick={onClose}>Cancel</button><button className={danger ? 'btn danger' : 'btn'} disabled={busy} onClick={onYes}>{confirm}</button></div>
    </Modal>
  );
}

export interface PersonRef { id: string; role: 'creator' | 'brand'; name: string; status?: string }

/** Approve or reject a waiting registration. Used from the inbox and from the profile. */
export function DecisionModal({ who, mode, onClose, onDone }: { who: PersonRef; mode: 'approve' | 'reject'; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState(''); const [strength, setStrength] = useState('60');
  const { run, busy } = useAction();
  const ok = mode === 'approve';
  return (
    <Modal title={`${ok ? 'Approve' : 'Reject'} ${who.name}`} onClose={onClose}>
      <PersonLink id={null} role={who.role} name={who.name} badge size={44} />
      {ok && who.role === 'creator' && <Field label="Profile strength (0 to 100)" hint="Your score after checking their channels. Higher scores are suggested for tasks first."><input className="in" type="number" min={0} max={100} value={strength} onChange={(e) => setStrength(e.target.value)} /></Field>}
      {!ok && <Field label="Reason" hint="Saved in the audit log."><textarea className="in" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
      <div className="row"><div className="sp" /><button className="btn sec" onClick={onClose}>Cancel</button>
        <button className={ok ? 'btn' : 'btn danger'} disabled={busy || (!ok && !reason.trim())} onClick={async () => {
          const done = await run(async () => {
            await api(`/admin/users/${who.id}/decision`, { body: { decision: mode, reason: reason || undefined } });
            if (ok && who.role === 'creator') await api(`/admin/creators/${who.id}/profile-strength`, { method: 'PUT', body: { strength: Number(strength) } });
          }, ok ? `${who.name} approved` : `${who.name} rejected`);
          if (done) { onDone(); onClose(); }
        }}>{ok ? 'Approve' : 'Reject'}</button></div>
    </Modal>
  );
}

export function SuspendModal({ who, restore, onClose, onDone }: { who: PersonRef; restore: boolean; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const { run, busy } = useAction();
  return (
    <Modal title={`${restore ? 'Restore' : 'Suspend'} ${who.name}`} onClose={onClose}>
      <PersonLink id={null} role={who.role} name={who.name} badge size={44} />
      <Field label="Reason" hint="Saved in the audit log."><input className="in" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <div className="row"><div className="sp" /><button className="btn sec" onClick={onClose}>Cancel</button>
        <button className={restore ? 'btn' : 'btn danger'} disabled={busy || !reason.trim()} onClick={async () => { if (await run(() => api(`/admin/users/${who.id}/${restore ? 'restore' : 'suspend'}`, { body: { reason } }), 'Done')) { onDone(); onClose(); } }}>{restore ? 'Restore' : 'Suspend'}</button></div>
    </Modal>
  );
}

/** Two bars per day (all visits, counted views). No library: plain boxes sized by percentage. */
export function BarChart({ data }: { data: { label: string; a: number; b: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.a));
  return (
    <div>
      <div className="bars" role="img" aria-label="Visits and counted views for the last 14 days">
        {data.map((d) => (
          <div key={d.label} className="bar-c" title={`${d.label}: ${d.b} counted of ${d.a} visits`}>
            <div className="bar-a" style={{ height: `${(d.a / max) * 100}%` }}><i style={{ height: d.a ? `${(d.b / d.a) * 100}%` : 0 }} /></div>
            <small>{d.label.slice(8)}</small>
          </div>))}
      </div>
      <div className="row" style={{ gap: 16, marginTop: 8 }}><span className="key k-b">Counted views</span><span className="key k-a">Other visits</span></div>
    </div>
  );
}

const WHAT: Record<string, [string, string]> = {
  'user.approve': ['approved', 'check'], 'user.reject': ['rejected', 'x'], 'user.suspend': ['suspended', 'flag'], 'user.restore': ['restored', 'check'],
  'creator.profile_strength': ['set the profile strength of', 'star'], 'campaign.approve': ['approved the campaign', 'megaphone'], 'campaign.reject': ['rejected the campaign', 'x'],
  'campaign.withdraw': ['withdrew the campaign', 'x'], 'task.assign': ['assigned the task', 'tasks'], 'task.test_views': ['added test views to', 'eye'], 'task.test_end': ['ended the deadline early on', 'clock'], 'claim.approve': ['approved the claim for', 'shield'], 'claim.reject': ['rejected the claim for', 'x'],
  'claim.request': ['requested a claim for', 'shield'], 'redemption.approve': ['approved the payout request of', 'bank'], 'redemption.reject': ['rejected the payout request of', 'x'],
  'redemption.paid': ['marked as paid the request of', 'bank'], 'redemption.failed': ['marked as failed the transfer to', 'x'], 'payout.export': ['downloaded the bank batch', 'list'],
  'setting.update': ['changed the setting', 'gear'], 'pan.view': ['viewed the PAN of', 'idcard'], 'payout_details.update': ['updated payout details for', 'wallet'],
  'profile.update': ['updated the profile of', 'person'], 'auth.password_change': ['changed their password', 'idcard'], 'auth.password_reset': ['reset their password', 'idcard'],
};
export function describeAction(action: string): { verb: string; icon: string } {
  const w = WHAT[action];
  if (w) return { verb: w[0], icon: w[1] };
  if (action.startsWith('payment.')) return { verb: `recorded a ${action.slice(8)} payment`, icon: 'wallet' };
  return { verb: action.replace(/[._]/g, ' '), icon: 'eye' };
}

export const Kv = ({ icon, label, children }: { icon: string; label: string; children: ReactNode }) => (
  <div><Icon n={icon} /><span><small>{label}</small>{children}</span></div>
);
export const money = inr;
