import type { ReactNode } from 'react';
import { Shell, type NavGroup } from '@/components/Shell';

const nav: NavGroup[] = [
  { label: 'Campaigns', items: [
    { href: '/brand', label: 'Dashboard', tab: true, icon: 'home' },
    { href: '/brand/campaigns', label: 'Campaigns', tab: true, icon: 'megaphone' },
    { href: '/brand/campaigns/new', label: 'New campaign', tab: true, icon: 'plus' },
    { href: '/brand/creators', label: 'Find creators', tab: true, icon: 'search' },
  ] },
  { label: 'Billing', items: [
    { href: '/brand/plans', label: 'Plan and wallet', icon: 'wallet' },
    { href: '/brand/invoices', label: 'Invoices', icon: 'receipt' },
    { href: '/brand/payouts', label: 'Refunds', icon: 'refund' },
  ] },
  { label: 'Account', items: [
    { href: '/brand/profile', label: 'Business profile', icon: 'building' },
    { href: '/brand/support', label: 'Support', icon: 'help' },
  ] },
];
export default function BrandLayout({ children }: { children: ReactNode }) {
  return <Shell role="brand" nav={nav}>{children}</Shell>;
}
