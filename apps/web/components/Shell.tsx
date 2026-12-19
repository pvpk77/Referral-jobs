'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import type { Me } from '@/lib/hooks';
import { Avatar, Icon, PageLoading } from './ui';
import { LogoMark } from './Logo';
import { Bell } from './Bell';

export interface SubItem { href: string; label: string; badge?: number; tone?: 'creator' | 'brand' }
export interface NavItem { href: string; label: string; icon: string; badge?: number; children?: SubItem[] }
export interface NavGroup { label?: string; items: NavItem[] }

const PORTAL: Record<Me['role'], { icon: string; text: string }> = {
  admin: { icon: 'shield', text: 'Admin console' },
  creator: { icon: 'person', text: 'Creator space' },
  brand: { icon: 'building', text: 'Brand space' },
};

/** Does this nav link point at the page we are on? Query parts must match too, so sub-tabs light up correctly. */
function useIsOn() {
  const path = usePathname();
  const params = useSearchParams();
  return (href: string, opts?: { whole?: boolean; fallback?: boolean }) => {
    const [p, q] = href.split('?');
    const pathOk = opts?.whole === false ? path.startsWith(p) : p.split('/').length <= 2 ? path === p : path === p || path.startsWith(`${p}/`);
    if (!pathOk) return false;
    if (!q) return true;
    const want = new URLSearchParams(q);
    for (const [k, v] of want) if ((params.get(k) ?? '') !== v) return !!opts?.fallback && !params.get(k);
    return true;
  };
}

function ShellInner({ role, nav, children, foot }: { role: Me['role']; nav: NavGroup[]; children: ReactNode; foot?: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const on = useIsOn();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    api<{ user: Me }>('/auth/me')
      .then(({ user }) => {
        if (user.role !== role) router.replace(`/${user.role}`);
        else setMe(user);
      })
      .catch(() => router.replace('/login'));
  }, [role, router]);

  // Where are we? Used for the breadcrumb and the browser tab title.
  let crumb: string[] = [];
  for (const g of nav) for (const it of g.items) {
    const kid = it.children?.find((c, i) => on(c.href, { fallback: i === 0 }));
    const here = it.children ? on(it.href.split('?')[0]) : on(it.href);
    if (here && crumb.length === 0) crumb = [...(g.label ? [g.label] : []), it.label, ...(kid && it.children!.length > 1 ? [kid.label] : [])];
  }
  if (crumb.length === 0) for (const g of nav) for (const it of g.items) if (crumb.length === 0 && on(it.href.split('?')[0])) crumb = [...(g.label ? [g.label] : []), it.label];
  const title = crumb[crumb.length - 1] ?? 'Dashboard';
  useEffect(() => { document.title = `${title} · ReferralJobs`; }, [title, path]);
  if (!me) return <PageLoading />;

  return (
    <div className="app">
      <nav className="side" aria-label="Main">
        <div className="logo"><LogoMark />ReferralJobs</div>
        <div className={`portal ${role}`}><Icon n={PORTAL[role].icon} />{PORTAL[role].text}</div>
        {nav.map((g, gi) => (
          <div className="ng" key={gi}>
            {g.label && <div className="ng-h">{g.label}</div>}
            {g.items.map((n) => {
              const open = n.children ? on(n.href.split('?')[0]) : false;
              const active = n.children ? open : on(n.href);
              const total = n.badge;
              return (
                <div key={n.href} className={`ni${open ? ' open' : ''}`}>
                  <Link href={n.href} className={`nv${active && !n.children ? ' on' : ''}${open ? ' on' : ''}`} aria-current={active && !n.children ? 'page' : undefined}>
                    <span className="ic"><Icon n={n.icon} /></span>{n.label}<span className="grow" />
                    {total ? <span className="badge">{total}</span> : null}
                    {n.children && <svg className="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>}
                  </Link>
                  {n.children && open && (
                    <div className="sub">
                      {n.children.map((c, i) => {
                        const a = on(c.href, { fallback: i === 0 });
                        return (
                          <Link key={c.href} href={c.href} className={`sb${c.tone ? ` t-${c.tone}` : ''}${a ? ' on' : ''}`} aria-current={a ? 'page' : undefined}>
                            <span className="dot" />{c.label}<span className="grow" />{c.badge ? <span className="badge">{c.badge}</span> : null}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        {foot && <div className="sidecard">{foot}</div>}
      </nav>
      <div className="main" id="main" tabIndex={-1}>
        <header className="top">
          <span className="top-logo"><LogoMark size={30} /></span>
          <div className="crumbs" aria-label="You are here">
            {crumb.map((c, i) => <span className="row" style={{ gap: 8 }} key={i}>{i > 0 && <Icon n="chev" />}{i === crumb.length - 1 ? <b>{c}</b> : <span>{c}</span>}</span>)}
          </div>
          <div className="sp" />
          {role !== 'admin' && <Bell />}
          <div className="who">
            <Avatar role={role} name={me.displayName} size={38} />
            <div><b>{me.displayName}</b><small>{role === 'admin' ? 'Administrator' : role === 'creator' ? 'Creator account' : 'Brand account'}</small></div>
          </div>
          <button className="btn sec sm" onClick={async () => { await api('/auth/logout', { method: 'POST', body: {} }).catch(() => {}); router.replace('/login'); }}>
            <Icon n="out" />Sign out
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function Shell(props: { role: Me['role']; nav: NavGroup[]; children: ReactNode; foot?: ReactNode }) {
  return <Suspense fallback={<PageLoading />}><ShellInner {...props} /></Suspense>;
}
