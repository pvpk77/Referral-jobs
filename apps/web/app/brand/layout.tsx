import type { ReactNode } from 'react';
import { Shell } from '@/components/Shell';

const nav = [
  { href: '/brand', label: 'Dashboard', icon: 'home' },
  { href: '/brand/campaigns/new', label: 'New campaign', icon: 'plus' },
  { href: '/brand/plans', label: 'Plan and wallet', icon: 'wallet' },
  { href: '/brand/invoices', label: 'Invoices', icon: 'list' },
  { href: '/brand/payouts', label: 'Refunds', icon: 'bank' },
  { href: '/brand/profile', label: 'Profile', icon: 'users' },
  { href: '/brand/support', label: 'Support', icon: 'help' },
];
export default function BrandLayout({ children }: { children: ReactNode }) {
  return <Shell role="brand" nav={nav}>{children}</Shell>;
}
