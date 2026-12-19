import type { ReactNode } from 'react';
import { Shell, type NavGroup } from '@/components/Shell';

const nav: NavGroup[] = [
  { label: 'Work', items: [
    { href: '/creator', label: 'My tasks', icon: 'tasks' },
    { href: '/creator/leaderboard', label: 'Leaderboard', icon: 'trophy' },
  ] },
  { label: 'Money', items: [
    { href: '/creator/earnings', label: 'Earnings', icon: 'receipt' },
    { href: '/creator/payouts', label: 'Payouts', icon: 'wallet' },
  ] },
  { label: 'Account', items: [
    { href: '/creator/profile', label: 'Profile', icon: 'person' },
    { href: '/creator/support', label: 'Support', icon: 'help' },
  ] },
];
export default function CreatorLayout({ children }: { children: ReactNode }) {
  return <Shell role="creator" nav={nav}>{children}</Shell>;
}
