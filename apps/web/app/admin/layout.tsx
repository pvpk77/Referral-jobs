'use client';
import { useEffect, type ReactNode } from 'react';
import { Shell, type NavGroup } from '@/components/Shell';
import { useApi } from '@/lib/hooks';

interface Overview { waiting: { registrations: number; campaigns: number; claims: number; redemptions: number; toPay: number; tickets: number; unassignedTasks: number } }
const count = (rows: { role: string }[] | null, role: string) => (rows ?? []).filter((r) => r.role === role).length;

export default function AdminLayout({ children }: { children: ReactNode }) {
  const o = useApi<Overview>('/admin/overview');
  const pending = useApi<{ role: string }[]>('/admin/users/pending');
  const toDecide = useApi<{ role: string }[]>('/admin/redemptions?status=open');
  const toPay = useApi<{ role: string }[]>('/admin/redemptions?status=approved');
  // Counts in the sidebar stay fresh: after any action on a page, and once a minute.
  useEffect(() => {
    const refresh = () => { o.reload(); pending.reload(); toDecide.reload(); toPay.reload(); };
    window.addEventListener('rj:changed', refresh);
    const t = setInterval(refresh, 60_000);
    return () => { window.removeEventListener('rj:changed', refresh); clearInterval(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const w = o.data?.waiting;
  const regC = count(pending.data, 'creator'), regB = count(pending.data, 'brand');
  const payRows = [...(toDecide.data ?? []), ...(toPay.data ?? [])];
  const payC = count(payRows, 'creator'), payB = count(payRows, 'brand');
  const nav: NavGroup[] = [
    { items: [{ href: '/admin', label: 'Overview', icon: 'chart' }] },
    { label: 'People', items: [
      { href: '/admin/registrations', label: 'Registrations', icon: 'inbox', badge: regC + regB, children: [
        { href: '/admin/registrations?kind=all', label: 'All waiting', badge: regC + regB },
        { href: '/admin/registrations?kind=creator', label: 'Creators', badge: regC, tone: 'creator' },
        { href: '/admin/registrations?kind=brand', label: 'Brands', badge: regB, tone: 'brand' },
      ] },
      { href: '/admin/users?role=creator', label: 'Creators', icon: 'person' },
      { href: '/admin/users?role=brand', label: 'Brands', icon: 'building' },
    ] },
    { label: 'Campaigns and work', items: [
      { href: '/admin/campaigns', label: 'Campaign requests', icon: 'megaphone', badge: w?.campaigns },
      { href: '/admin/tasks', label: 'Tasks', icon: 'tasks', badge: w?.unassignedTasks, children: [
        { href: '/admin/tasks?status=posted', label: 'To assign', badge: w?.unassignedTasks },
        { href: '/admin/tasks?status=assigned', label: 'Assigned' },
        { href: '/admin/tasks?status=in_progress', label: 'In progress' },
        { href: '/admin/tasks?status=target_reached', label: 'Target reached' },
      ] },
      { href: '/admin/claims', label: 'Claims to verify', icon: 'shield', badge: w?.claims },
    ] },
    { label: 'Money', items: [
      { href: '/admin/redemptions', label: 'Payouts and refunds', icon: 'bank', badge: payC + payB, children: [
        { href: '/admin/redemptions?kind=all', label: 'All requests', badge: payC + payB },
        { href: '/admin/redemptions?kind=creator', label: 'Creator payouts', badge: payC, tone: 'creator' },
        { href: '/admin/redemptions?kind=brand', label: 'Brand refunds', badge: payB, tone: 'brand' },
      ] },
    ] },
    { label: 'Help and system', items: [
      { href: '/admin/support', label: 'Support tickets', icon: 'help', badge: w?.tickets },
      { href: '/admin/settings', label: 'Settings', icon: 'gear' },
      { href: '/admin/audit', label: 'Audit log', icon: 'eye' },
    ] },
  ];
  return <Shell role="admin" nav={nav}>{children}</Shell>;
}
