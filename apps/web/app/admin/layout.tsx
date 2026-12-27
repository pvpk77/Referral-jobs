'use client';
import { useEffect, type ReactNode } from 'react';
import { Shell, type NavGroup } from '@/components/Shell';
import { useApi } from '@/lib/hooks';

interface Overview { waiting: { registrations: number; campaigns: number; claims: number; redemptions: number; toPay: number; tickets: number; unassignedTasks: number; viewReports?: number } }

export default function AdminLayout({ children }: { children: ReactNode }) {
  const o = useApi<Overview>('/admin/overview');
  // Counts in the sidebar stay fresh: after any action on a page, and once a minute.
  useEffect(() => {
    const refresh = () => o.reload();
    window.addEventListener('rj:changed', refresh);
    const t = setInterval(refresh, 60_000);
    return () => { window.removeEventListener('rj:changed', refresh); clearInterval(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const w = o.data?.waiting;
  const nav: NavGroup[] = [
    { items: [{ href: '/admin', label: 'Overview', tab: true, icon: 'chart' }] },
    { label: 'People', items: [
      { href: '/admin/registrations', label: 'Registrations', tab: true, icon: 'inbox', badge: w?.registrations },
      { href: '/admin/creators', label: 'Creators', icon: 'person' },
      { href: '/admin/brands', label: 'Brands', icon: 'building' },
    ] },
    { label: 'Work', items: [
      { href: '/admin/campaigns', label: 'Campaigns', icon: 'megaphone', badge: w?.campaigns },
      { href: '/admin/tasks', label: 'Tasks', tab: true, icon: 'tasks', badge: w ? w.unassignedTasks + (w.viewReports ?? 0) : undefined },
      { href: '/admin/claims', label: 'Claims', icon: 'shield', badge: w?.claims },
    ] },
    { label: 'Money', items: [{ href: '/admin/redemptions', label: 'Payouts', tab: true, icon: 'bank', badge: w ? w.redemptions + w.toPay : undefined }] },
    { label: 'System', items: [
      { href: '/admin/support', label: 'Support', icon: 'help', badge: w?.tickets },
      { href: '/admin/settings', label: 'Settings', icon: 'gear' },
      { href: '/admin/audit', label: 'Audit log', icon: 'eye' },
    ] },
  ];
  return <Shell role="admin" nav={nav}>{children}</Shell>;
}
