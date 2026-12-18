import type { ReactNode } from 'react';
import { Shell } from '@/components/Shell';

const nav = [
  { href: '/creator', label: 'My tasks', icon: 'tasks' },
  { href: '/creator/leaderboard', label: 'Leaderboard', icon: 'trophy' },
  { href: '/creator/payouts', label: 'Earnings and payouts', icon: 'wallet' },
  { href: '/creator/profile', label: 'Profile', icon: 'users' },
  { href: '/creator/support', label: 'Support', icon: 'help' },
];
export default function CreatorLayout({ children }: { children: ReactNode }) {
  return <Shell role="creator" nav={nav}>{children}</Shell>;
}
