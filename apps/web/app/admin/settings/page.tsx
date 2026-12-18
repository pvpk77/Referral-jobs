'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { inr } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Field, Modal, Page } from '@/components/ui';

interface S { key: string; value: number | string | string[] }
interface Plans { plans: { id: string; name: string; pricePaise: number; validityMonths: number; campaignLimit: number | null }[] }
const LABEL: Record<string, [string, string]> = {
  min_creator_redemption_paise: ['Smallest creator payout', 'paise'], min_brand_refund_paise: ['Smallest brand refund', 'paise'], default_min_delivery_pct: ['Default minimum delivery', '%'],
  settlement_window_start_day: ['Payment window starts on day', ''], settlement_window_end_day: ['Payment window ends on day', ''], min_topup_paise: ['Smallest top-up', 'paise'],
  min_views_target: ['Smallest campaign (views)', ''], min_paise_per_1000_views: ['Lowest price per 1,000 views', 'paise'], suggested_paise_per_1000_views: ['Suggested price per 1,000 views', 'paise'],
  max_active_tasks_per_creator: ['Tasks a creator can hold at once', ''], allowed_countries: ['Countries that count', 'codes, comma separated'],
  gst_rate_pct: ['GST rate on invoices', '% included in the price brands pay'], platform_legal_name: ['Company name on invoices', ''], platform_gstin: ['Company GSTIN', '15 characters'],
  platform_state_code: ['Company GST state code', '2 digits, like 29 for Karnataka'], platform_address: ['Company address on invoices', ''], invoice_prefix: ['Invoice number prefix', 'capital letters or digits'],
};
const TEXT = new Set(['platform_legal_name', 'platform_gstin', 'platform_state_code', 'platform_address', 'invoice_prefix']);

export default function Settings() {
  const s = useApi<S[]>('/admin/settings');
  const p = useApi<Plans>('/plans');
  const [edit, setEdit] = useState<S | null>(null); const [val, setVal] = useState(''); const [why, setWhy] = useState('');
  const [plan, setPlan] = useState<{ id?: string; name: string; price: string; months: string; limit: string } | null>(null);
  const { run, busy } = useAction();
  const show = (x: S) => Array.isArray(x.value) ? x.value.join(', ') : x.key.endsWith('_paise') || x.key.includes('paise_per') ? `${x.value} (${inr(Number(x.value))})` : String(x.value);
  return (
    <Page title="Settings" sub="Every change asks for a reason and is saved in the audit log.">
      <Card title="Rules" className="pad0"><Async state={s}>{(rows) => (
        <div className="tw"><table className="tbl"><tbody>{rows.map((x) => (
          <tr key={x.key}><td className="strong">{LABEL[x.key]?.[0] ?? x.key}</td><td>{show(x)}</td><td className="right"><button className="btn sm sec" onClick={() => { setEdit(x); setVal(Array.isArray(x.value) ? x.value.join(', ') : String(x.value)); setWhy(''); }}>Change</button></td></tr>))}</tbody></table></div>)}</Async></Card>
      <Card title="Invoices" actions={<a className="btn sm sec" href="/api/admin/invoices.csv" download>Download all (CSV)</a>}>
        <p className="mut" style={{ margin: 0 }}>The company details above appear on every invoice. They are sample values until the client confirms the real ones. Invoices already issued never change.</p>
      </Card>
      <Card title="Plans" actions={<button className="btn sm" onClick={() => setPlan({ name: '', price: '', months: '12', limit: '' })}>Add plan</button>} className="pad0"><Async state={p}>{(d) => (
        <div className="tw"><table className="tbl"><thead><tr><th>Name</th><th>Price</th><th>Validity</th><th>Campaigns</th><th /></tr></thead><tbody>{d.plans.map((x) => (
          <tr key={x.id}><td className="strong">{x.name}</td><td>{inr(x.pricePaise)}</td><td>{x.validityMonths} months</td><td>{x.campaignLimit ?? 'Unlimited'}</td>
            <td className="right"><button className="btn sm sec" onClick={() => setPlan({ id: x.id, name: x.name, price: String(x.pricePaise / 100), months: String(x.validityMonths), limit: x.campaignLimit ? String(x.campaignLimit) : '' })}>Edit</button></td></tr>))}</tbody></table></div>)}</Async></Card>
      {edit && (
        <Modal title={LABEL[edit.key]?.[0] ?? edit.key} onClose={() => setEdit(null)}>
          <Field label="New value" hint={LABEL[edit.key]?.[1]}><input className="in" value={val} onChange={(e) => setVal(e.target.value)} /></Field>
          <Field label="Why are you changing it?"><input className="in" value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
          <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setEdit(null)}>Cancel</button>
            <button className="btn" disabled={busy || !val.trim() || !why.trim()} onClick={async () => {
              const value = Array.isArray(edit.value) ? val.split(',').map((x) => x.trim()).filter(Boolean) : TEXT.has(edit.key) ? val.trim() : Number(val);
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
