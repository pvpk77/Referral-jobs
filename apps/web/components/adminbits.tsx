'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { inr } from '@/lib/format';
import { useAction, useDeferred } from '@/lib/hooks';
import { Avatar, Field, Icon, Modal, RoleBadge } from './ui';

export const profileHref = (role: string, id: string) => `/admin/${role === 'brand' ? 'brands' : 'creators'}/${id}`;

/** A person or business, shown the same way everywhere: avatar, name, and a link to the full profile. */
export function PersonLink({ id, role, name, sub, size = 36, badge, src }: { id: string | null; role: 'creator' | 'brand'; name: string; sub?: ReactNode; size?: number; badge?: boolean; src?: string | null }) {
  const inner = (
    <>
      <Avatar role={role} name={name} size={size} src={src} />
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
export function DecisionModal({ who, mode, onClose, onDone, onDecided }: { who: PersonRef; mode: 'approve' | 'reject'; onClose: () => void; onDone: () => unknown; onDecided?: () => void }) {
  const [reason, setReason] = useState(''); const [strength, setStrength] = useState('60');
  const { defer } = useDeferred();
  const ok = mode === 'approve';
  // The modal closes at once; the decision is sent after the Undo window.
  const decide = () => {
    const r = reason; const st = Number(strength);
    defer({
      id: who.id, label: ok ? `${who.name} approved` : `${who.name} rejected`, after: onDone,
      commit: async () => {
        await api(`/admin/users/${who.id}/decision`, { body: { decision: mode, reason: r || undefined } });
        if (ok && who.role === 'creator') await api(`/admin/creators/${who.id}/profile-strength`, { method: 'PUT', body: { strength: st } });
      },
    });
    onClose(); onDecided?.();
  };
  return (
    <Modal title={`${ok ? 'Approve' : 'Reject'} ${who.name}`} onClose={onClose}>
      <PersonLink id={null} role={who.role} name={who.name} badge size={44} />
      {ok && who.role === 'creator' && <Field label="Profile strength (0 to 100)" hint="Your score after checking their channels. Higher scores are suggested for tasks first."><input className="in" type="number" min={0} max={100} value={strength} onChange={(e) => setStrength(e.target.value)} /></Field>}
      {!ok && <Field label="Reason" hint="Saved in the audit log."><textarea className="in" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
      <div className="row"><div className="sp" /><button className="btn sec" onClick={onClose}>Cancel</button>
        <button className={ok ? 'btn' : 'btn danger'} disabled={!ok && !reason.trim()} onClick={decide}>{ok ? 'Approve' : 'Reject'}</button></div>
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
/** Rounds an axis maximum up to 1, 2, 2.5 or 5 times a power of ten, so gridlines land on clean numbers. */
function niceStep(max: number) {
  const raw = Math.max(1, max) / 4; const p = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= raw) ?? 10) * p;
}
const DAY = 86400_000;
const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);
const short = (k: string) => new Date(`${k}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Visits per day: counted views stacked inside all visits. Missing days are filled in as zero so the
 *  time axis is honest, and hovering or focusing a day shows its exact numbers. */
export function BarChart({ data, days = 14 }: { data: { label: string; a: number; b: number }[]; days?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const byKey = new Map(data.map((d) => [d.label.slice(0, 10), d]));
  const dated = data.every((d) => /^\d{4}-\d{2}-\d{2}/.test(d.label));
  const end = dated && data.length ? Math.max(Date.now(), ...data.map((d) => Date.parse(d.label.slice(0, 10)))) : Date.now();
  const rows = dated
    ? Array.from({ length: days }, (_, i) => { const k = dayKey(end - (days - 1 - i) * DAY); const d = byKey.get(k); return { k, a: d?.a ?? 0, b: d?.b ?? 0 }; })
    : data.map((d) => ({ k: d.label, a: d.a, b: d.b }));
  const step = niceStep(Math.max(...rows.map((r) => r.a), 0));
  const top = step * 4; const ticks = [0, 1, 2, 3, 4].map((i) => i * step);
  const tb = rows.reduce((s, r) => s + r.b, 0); const ta = rows.reduce((s, r) => s + r.a, 0);
  const empty = ta === 0; const every = rows.length > 10 ? 3 : 1;
  const h = hover === null ? null : rows[hover]!;
  return (
    <div className="vc">
      <div className="vc-legend">
        <span className="key k-b">Counted views<b>{tb.toLocaleString('en-IN')}</b></span>
        <span className="key k-a">Other visits<b>{(ta - tb).toLocaleString('en-IN')}</b></span>
      </div>
      <div className="vc-plot">
        <div className="vc-y" aria-hidden="true">{ticks.map((t) => <span key={t} style={{ bottom: `${(t / top) * 100}%` }}>{t >= 1000 ? `${+(t / 1000).toFixed(1)}k` : t}</span>)}</div>
        <div className="vc-area" onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => <i key={t} className={`vc-g${t === 0 ? ' z' : ''}`} style={{ bottom: `${(t / top) * 100}%` }} />)}
          <div className="vc-bars" role="list" aria-label={`Visits per day, last ${rows.length} days`}>
            {rows.map((r, i) => (
              <button key={r.k} role="listitem" className={`vc-c${hover === i ? ' on' : ''}${hover !== null && hover !== i ? ' dim' : ''}`}
                aria-label={`${short(r.k)}: ${r.b} counted of ${r.a} visits`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
                <span className="vc-a" style={{ height: `${(r.a / top) * 100}%` }}><span className="vc-b" style={{ height: r.a ? `${(r.b / r.a) * 100}%` : 0 }} /></span>
              </button>))}
          </div>
          {h && (
            <div className={`vc-tip${hover! > rows.length / 2 ? ' l' : ''}`} style={{ left: `${((hover! + 0.5) / rows.length) * 100}%` }}>
              <b>{dated ? short(h.k) : h.k}</b>
              <span><i className="d b" />Counted<em>{h.b.toLocaleString('en-IN')}</em></span>
              <span><i className="d a" />Other<em>{(h.a - h.b).toLocaleString('en-IN')}</em></span>
            </div>)}
          {empty && <div className="vc-empty">No visits in this period yet</div>}
        </div>
      </div>
      <div className="vc-x" aria-hidden="true">{rows.map((r, i) => <span key={r.k}>{i % every === (rows.length - 1) % every ? (dated ? short(r.k) : r.k) : ''}</span>)}</div>
    </div>
  );
}

const WHAT: Record<string, [string, string]> = {
  'user.signup': ['signed up', 'person'], 'user.submit_verification': ['sent details to verify', 'inbox'], 'user.approve': ['approved', 'check'], 'user.reject': ['rejected', 'x'], 'user.suspend': ['suspended', 'flag'], 'user.restore': ['restored', 'check'],
  'creator.profile_strength': ['set the profile strength of', 'star'], 'campaign.approve': ['approved the campaign', 'megaphone'], 'campaign.reject': ['rejected the campaign', 'x'],
  'campaign.withdraw': ['withdrew the campaign', 'x'], 'task.assign': ['assigned the task', 'tasks'], 'task.test_views': ['added test views to', 'eye'], 'task.test_end': ['ended the deadline early on', 'clock'], 'claim.approve': ['approved the claim for', 'shield'], 'claim.reject': ['rejected the claim for', 'x'],
  'claim.request': ['requested a claim for', 'shield'], 'redemption.approve': ['approved the payout request of', 'bank'], 'redemption.reject': ['rejected the payout request of', 'x'],
  'redemption.paid': ['marked as paid the request of', 'bank'], 'redemption.failed': ['marked as failed the transfer to', 'x'], 'payout.export': ['downloaded the bank batch', 'list'],
  'setting.update': ['changed the setting', 'gear'], 'pan.view': ['viewed the PAN of', 'idcard'], 'payout_details.update': ['updated payout details for', 'wallet'],
  'profile.update': ['updated the profile of', 'person'], 'plan.create': ['added the plan', 'layers'], 'plan.update': ['changed the plan', 'layers'],
  'topup.update': ['changed the quick top-up amounts', 'wallet'], 'auth.password_change': ['changed their password', 'idcard'], 'auth.password_reset': ['reset their password', 'idcard'],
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
