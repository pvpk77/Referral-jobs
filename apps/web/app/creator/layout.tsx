import type { ReactNode } from 'react';
import { Shell, type NavGroup } from '@/components/Shell';

const nav: NavGroup[] = [
  { label: 'Work', items: [
    { href: '/creator', label: 'My tasks', tab: true, icon: 'tasks' },
    { href: '/creator/leaderboard', label: 'Leaderboard', icon: 'trophy' },
  ] },
  { label: 'Money', items: [
    { href: '/creator/earnings', label: 'Earnings', tab: true, icon: 'receipt' },
    { href: '/creator/payouts', label: 'Payouts', tab: true, icon: 'wallet' },
  ] },
  { label: 'Account', items: [
    { href: '/creator/profile', label: 'Profile', tab: true, icon: 'person' },
    { href: '/creator/support', label: 'Support', icon: 'help' },
  ] },
];
export default function CreatorLayout({ children }: { children: ReactNode }) {
  return <Shell role="creator" nav={nav}>{children}</Shell>;
}
