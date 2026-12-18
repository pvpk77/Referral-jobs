'use client';
import type { ReactNode } from 'react';
import { Shell } from '@/components/Shell';
import { useApi } from '@/lib/hooks';

interface Overview { waiting: { registrations: number; campaigns: number; claims: number; redemptions: number; toPay: number; tickets: number; unassignedTasks: number } }

export default function AdminLayout({ children }: { children: ReactNode }) {
  const o = useApi<Overview>('/admin/overview');
  const w = o.data?.waiting;
  const nav = [
    { href: '/admin', label: 'Overview', icon: 'chart' },
    { href: '/admin/registrations', label: 'Registrations', icon: 'users', badge: w?.registrations },
    { href: '/admin/campaigns', label: 'Campaigns', icon: 'megaphone', badge: w?.campaigns },
    { href: '/admin/tasks', label: 'Tasks', icon: 'tasks', badge: w?.unassignedTasks },
    { href: '/admin/claims', label: 'Claims', icon: 'shield', badge: w?.claims },
    { href: '/admin/redemptions', label: 'Payouts', icon: 'bank', badge: (w?.redemptions ?? 0) + (w?.toPay ?? 0) },
    { href: '/admin/users', label: 'People', icon: 'list' },
    { href: '/admin/support', label: 'Support', icon: 'help', badge: w?.tickets },
    { href: '/admin/settings', label: 'Settings', icon: 'gear' },
    { href: '/admin/audit', label: 'Audit log', icon: 'eye' },
  ];
  return <Shell role="admin" nav={nav}>{children}</Shell>;
}
