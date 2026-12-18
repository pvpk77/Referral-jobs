'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import type { Me } from '@/lib/hooks';
import { Icon, Loading } from './ui';

export interface NavItem { href: string; label: string; icon: string; badge?: number }

export function Shell({ role, nav, children, foot }: { role: Me['role']; nav: NavItem[]; children: ReactNode; foot?: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    api<{ user: Me }>('/auth/me')
      .then(({ user }) => {
        if (user.role !== role) router.replace(`/${user.role}`);
        else setMe(user);
      })
      .catch(() => router.replace('/login'));
  }, [role, router]);

  if (!me) return <Loading />;
  const initials = me.displayName.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const on = (href: string) => (href === `/${role}` ? path === href : path.startsWith(href));
  return (
    <div className="app">
      <nav className="side" aria-label="Main">
        <div className="logo"><i />ReferralJobs</div>
        {nav.map((n) => (
          <Link key={n.href} href={n.href} className={on(n.href) ? 'on' : ''} aria-current={on(n.href) ? 'page' : undefined}>
            <Icon n={n.icon} />{n.label}{n.badge ? <span className="badge">{n.badge}</span> : null}
          </Link>
        ))}
        {foot && <div className="sidecard">{foot}</div>}
      </nav>
      <div className="main">
        <header className="top">
          <div className="sp" />
          <div className="who"><div className="ava">{initials}</div><div><b>{me.displayName}</b><small>{me.role}</small></div></div>
          <button className="btn sec sm" onClick={async () => { await api('/auth/logout', { method: 'POST', body: {} }).catch(() => {}); router.replace('/login'); }}>
            <Icon n="out" />Sign out
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
