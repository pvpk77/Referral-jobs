'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { inr, num } from '@/lib/format';
import { useAction, useApi, useToast } from '@/lib/hooks';
import { Async, Card, Field, Icon, Modal, Page } from '@/components/ui';

interface S { key: string; value: number | string | string[] }
interface Plans { plans: { id: string; name: string; pricePaise: number; validityMonths: number; campaignLimit: number | null }[] }
type Kind = 'paise' | 'pct' | 'count' | 'views' | 'day' | 'list' | 'text';
const META: Record<string, { label: string; kind: Kind; hint?: string; group: string }> = {
  min_creator_redemption_paise: { label: 'Smallest creator payout', kind: 'paise', group: 'Money limits' },
  min_brand_refund_paise: { label: 'Smallest brand refund', kind: 'paise', group: 'Money limits' },
  min_topup_paise: { label: 'Smallest wallet top-up', kind: 'paise', group: 'Money limits' },
  min_paise_per_1000_views: { label: 'Hidden floor per 1,000 views', kind: 'paise', hint: 'Brands never see this. Offers below it are refused with a general message.', group: 'Money limits' },
  suggested_paise_per_1000_views: { label: 'Target price per 1,000 views', kind: 'paise', hint: 'Only for admins: campaign reviews show whether an offer reaches it.', group: 'Money limits' },
  default_min_delivery_pct: { label: 'Minimum delivery to earn a reward', kind: 'pct', hint: 'Below this share of the target the creator earns nothing.', group: 'Tasks and views' },
  max_active_tasks_per_creator: { label: 'Tasks a creator can hold at once', kind: 'count', group: 'Tasks and views' },
  min_views_target: { label: 'Smallest campaign', kind: 'views', group: 'Tasks and views' },
  allowed_countries: { label: 'Countries whose visits count', kind: 'list', hint: 'Two-letter codes, separated by commas. For example: IN', group: 'Tasks and views' },
  settlement_window_start_day: { label: 'Payout window opens on day', kind: 'day', hint: 'Day of the month, 1 to 28.', group: 'Payout window' },
  settlement_window_end_day: { label: 'Payout window closes after day', kind: 'day', hint: 'Day of the month, 1 to 28.', group: 'Payout window' },
  gst_rate_pct: { label: 'GST rate', kind: 'pct', hint: 'Included in the price brands pay.', group: 'Invoices and company' },
  invoice_prefix: { label: 'Invoice number prefix', kind: 'text', hint: 'Capital letters or digits.', group: 'Invoices and company' },
  platform_legal_name: { label: 'Company name', kind: 'text', group: 'Invoices and company' },
  platform_gstin: { label: 'Company GSTIN', kind: 'text', hint: '15 characters.', group: 'Invoices and company' },
  platform_state_code: { label: 'Company GST state code', kind: 'text', hint: '2 digits, like 29 for Karnataka.', group: 'Invoices and company' },
  platform_address: { label: 'Company address', kind: 'text', group: 'Invoices and company' },
};
const GROUPS = ['Money limits', 'Tasks and views', 'Payout window', 'Invoices and company'];
const SAMPLE_KEYS = new Set(['platform_legal_name', 'platform_gstin', 'platform_state_code', 'platform_address']);

export default function Settings() {
  const s = useApi<S[]>('/admin/settings');
  const p = useApi<Plans>('/plans');
  const [edit, setEdit] = useState<S | null>(null); const [val, setVal] = useState(''); const [why, setWhy] = useState('');
  const [plan, setPlan] = useState<{ id?: string; name: string; price: string; months: string; limit: string } | null>(null);
  const { run, busy } = useAction();
  const toast = useToast();
  const kindOf = (k: string): Kind => META[k]?.kind ?? 'text';
  const show = (x: S) => {
    const k = kindOf(x.key);
    if (Array.isArray(x.value)) return x.value.join(', ');
    if (k === 'paise') return inr(Number(x.value));
    if (k === 'pct') return `${x.value}%`;
    if (k === 'views') return `${num(Number(x.value))} views`;
    if (k === 'day') return `Day ${x.value}`;
    return String(x.value);
  };
  const toInput = (x: S) => Array.isArray(x.value) ? x.value.join(', ') : kindOf(x.key) === 'paise' ? String(Number(x.value) / 100) : String(x.value);
  const fromInput = (x: S, v: string): number | string | string[] => {
    const k = kindOf(x.key);
    if (Array.isArray(x.value)) return v.split(',').map((y) => y.trim().toUpperCase()).filter(Boolean);
    if (k === 'text') return v.trim();
    if (k === 'paise') return Math.round(parseFloat(v) * 100);
    return Number(v);
  };
  return (
    <Page title="Settings" icon="gear" tone="work">
      <Async state={s}>{(rows) => {
        const sample = rows.some((x) => SAMPLE_KEYS.has(x.key));
        return (
          <>
            {sample && <div className="alert"><Icon n="flag" /><span>Company name, GSTIN, state code and address are sample values. Replace them before real invoices go out.</span></div>}
            <div className="setgrid">
              {GROUPS.map((g) => (
                <Card key={g} title={g} actions={g === 'Invoices and company' ? <a className="btn sm sec" href="/api/admin/invoices.csv" download>Invoices (CSV)</a> : undefined}>
                  {rows.filter((x) => (META[x.key]?.group ?? 'Invoices and company') === g).sort((a, b) => Object.keys(META).indexOf(a.key) - Object.keys(META).indexOf(b.key)).map((x) => (
                    <button key={x.key} className="setrow" title={META[x.key]?.hint} onClick={() => { setEdit(x); setVal(toInput(x)); setWhy(''); }}>
                      <span>{META[x.key]?.label ?? x.key}</span><b>{show(x)}</b><Icon n="chev" />
                    </button>))}
                </Card>))}
            </div>
          </>); }}
      </Async>
      <Card title="Plans" actions={<button className="btn sm" onClick={() => setPlan({ name: '', price: '', months: '12', limit: '' })}>Add plan</button>}>
        <Async state={p}>{(d) => (
          <div className="grid g3">{d.plans.map((x) => (
            <button key={x.id} className="plancard" onClick={() => setPlan({ id: x.id, name: x.name, price: String(x.pricePaise / 100), months: String(x.validityMonths), limit: x.campaignLimit ? String(x.campaignLimit) : '' })}>
              <b>{x.name}</b><span className="price">{inr(x.pricePaise)}</span>
              <small>{x.campaignLimit ?? 'Unlimited'} campaigns, {x.validityMonths} months</small>
            </button>))}</div>)}</Async>
      </Card>
      {edit && (
        <Modal title={META[edit.key]?.label ?? edit.key} onClose={() => setEdit(null)}>
          <Field label={kindOf(edit.key) === 'paise' ? 'New value in ₹' : 'New value'} hint={META[edit.key]?.hint}><input className="in" value={val} inputMode={kindOf(edit.key) === 'text' || Array.isArray(edit.value) ? undefined : 'decimal'} onChange={(e) => setVal(e.target.value)} /></Field>
          <Field label="Why are you changing it?"><input className="in" value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
          <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setEdit(null)}>Cancel</button>
            <button className="btn" disabled={busy || !val.trim() || !why.trim()} onClick={async () => {
              const value = fromInput(edit, val);
              if (typeof value === 'number' && !Number.isFinite(value)) { toast('Enter a number'); return; }
              if (await run(() => api(`/admin/settings/${edit.key}`, { method: 'PUT', body: { value, reason: why } }), 'Setting saved')) { setEdit(null); s.reload(); }
            }}>Save</button></div>
        </Modal>)}
      {plan && (
        <Modal title={plan.id ? `Edit ${plan.name}` : 'Add plan'} onClose={() => setPlan(null)}>
          <Field label="Name"><input className="in" value={plan.name} onChange={(e) => setPlan({ ...plan, name: e.target.value })} /></Field>
          <div className="grid g2"><Field label="Price in ₹" hint="The same amount becomes wallet credit."><input className="in" inputMode="decimal" value={plan.price} onChange={(e) => setPlan({ ...plan, price: e.target.value })} /></Field>
            <Field label="Valid for (months)"><input className="in" type="number" min={1} value={plan.months} onChange={(e) => setPlan({ ...plan, months: e.target.value })} /></Field></div>
          <Field label="Campaign limit" hint="Leave empty for unlimited."><input className="in" type="number" min={1} value={plan.limit} onChange={(e) => setPlan({ ...plan, limit: e.target.value })} /></Field>
          <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setPlan(null)}>Cancel</button>
            <button className="btn" disabled={busy || !plan.name.trim() || !plan.price} onClick={async () => {
              if (await run(() => api('/admin/plans', { body: { id: plan.id, name: plan.name, pricePaise: Math.round(parseFloat(plan.price) * 100), validityMonths: Number(plan.months), campaignLimit: plan.limit ? Number(plan.limit) : null } }), 'Plan saved')) { setPlan(null); p.reload(); }
            }}>Save plan</button></div>
        </Modal>)}
    </Page>
  );
}
