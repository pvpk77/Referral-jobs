import { inr, num } from '@/lib/format';

export type SettingKind = 'paise' | 'pct' | 'count' | 'views' | 'day' | 'list' | 'text';
export interface SettingInfo { label: string; long?: string; kind: SettingKind; section: string; hint?: string; unit?: string; min?: number; max?: number }

/** Names, units and limits for every platform setting. Shared by Settings and the audit log. */
export const SETTING: Record<string, SettingInfo> = {
  min_paise_per_1000_views: { long: 'Hidden floor per 1,000 views', label: 'Hidden floor', kind: 'paise', section: 'pricing', hint: 'Brands never see it. Lower offers are refused.', unit: 'per 1,000', min: 1 },
  suggested_paise_per_1000_views: { long: 'Target price per 1,000 views', label: 'Target price', kind: 'paise', section: 'pricing', hint: 'Only admins see it, in campaign reviews.', unit: 'per 1,000', min: 1 },
  min_creator_redemption_paise: { long: 'Smallest creator payout', label: 'Creator payout', kind: 'paise', section: 'amounts', hint: 'Smallest amount a creator can withdraw.', min: 1 },
  min_brand_refund_paise: { long: 'Smallest brand refund', label: 'Brand refund', kind: 'paise', section: 'amounts', hint: 'Smallest wallet refund a brand can ask for.', min: 1 },
  min_topup_paise: { long: 'Smallest wallet top-up', label: 'Wallet top-up', kind: 'paise', section: 'amounts', hint: 'Smallest amount a brand can add.', min: 1 },
  default_min_delivery_pct: { label: 'Minimum delivery', kind: 'pct', section: 'rules', hint: 'Share of target views needed to earn.', unit: '%', min: 0, max: 100 },
  max_active_tasks_per_creator: { long: 'Tasks a creator can hold', label: 'Tasks per creator', kind: 'count', section: 'rules', hint: 'Running tasks one creator can hold.', unit: 'at once', min: 1, max: 50 },
  min_views_target: { label: 'Smallest campaign', kind: 'views', section: 'rules', hint: 'Fewest views a brand can order.', unit: 'views', min: 1 },
  allowed_countries: { label: 'Countries whose visits count', kind: 'list', section: 'rules' },
  settlement_window_start_day: { long: 'Payout window opening day', label: 'Opens on', kind: 'day', section: 'window', hint: 'Day of the month.', unit: 'day', min: 1, max: 28 },
  settlement_window_end_day: { long: 'Payout window closing day', label: 'Closes after', kind: 'day', section: 'window', hint: 'Day of the month.', unit: 'day', min: 1, max: 28 },
  platform_legal_name: { long: 'Company name on invoices', label: 'Company name', kind: 'text', section: 'invoices' },
  platform_gstin: { long: 'Company GSTIN', label: 'GSTIN', kind: 'text', section: 'invoices', hint: '15 characters.' },
  platform_state_code: { long: 'Company GST state code', label: 'GST state code', kind: 'text', section: 'invoices', hint: '29 for Karnataka.' },
  platform_address: { long: 'Company address', label: 'Address', kind: 'text', section: 'invoices' },
  invoice_prefix: { long: 'Invoice number prefix', label: 'Invoice prefix', kind: 'text', section: 'invoices', hint: 'Starts every invoice number.' },
  gst_rate_pct: { label: 'GST rate', kind: 'pct', section: 'invoices', hint: 'Included in what brands pay.', unit: '%', min: 0, max: 28 },
  topup_amounts: { label: 'Quick top-up amounts', kind: 'list', section: 'amounts' },
};

/** The name to use where the setting appears out of context, like the audit log. */
export const settingName = (k: string) => SETTING[k]?.long ?? SETTING[k]?.label ?? k.replace(/_/g, ' ');

/** A stored value as people read it: ₹500, 30%, Day 24, 500 views. */
export function formatSetting(key: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return 'not set';
  const s = SETTING[key];
  if (key === 'topup_amounts' && Array.isArray(v)) return v.map((x) => inr(Number(x))).join(', ');
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  switch (s?.kind) {
    case 'paise': return inr(Number(v));
    case 'pct': return `${v}%`;
    case 'views': return `${num(Number(v))} views`;
    case 'day': return `Day ${v}`;
    default: return String(v);
  }
}
