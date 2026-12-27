'use client';
import { installPrefetch } from '@/lib/prefetch';
import { ThemeSwitch, applyTheme } from './ThemeSwitch';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, Suspense, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { clearApiCache } from '@/lib/hooks';
import type { Me } from '@/lib/hooks';
import { Avatar, Icon, PageLoading } from './ui';
import { LogoMark } from './Logo';
import { Bell } from './Bell';

export interface SubItem { href: string; label: string; badge?: number; tone?: 'creator' | 'brand' }
export interface NavItem { href: string; label: string; icon: string; badge?: number; children?: SubItem[]; /** shown in the phone tab bar */ tab?: boolean }
export interface NavGroup { label?: string; items: NavItem[] }

const MeCtx = createContext<{ me: Me | null; reload: () => void }>({ me: null, reload: () => {} });
/** The signed-in person, shared by every page inside the dashboard shell. */
export const useMe = () => useContext(MeCtx);

/** Shown on every page until the account is verified, so nobody wonders why buttons refuse. */
function VerifyBanner({ me }: { me: Me }) {
  if (me.role === 'admin' || me.status === 'approved') return null;
  const href = `/${me.role}/verify`;
  if (me.status === 'rejected') return <div className="vbanner bad"><Icon n="flag" /><span><b>Verification needs changes.</b> {me.reason ?? 'See what to fix.'}</span><Link href={href} className="btn sm">Fix and resend</Link></div>;
  if (me.submittedAt) return <div className="vbanner wait"><Icon n="clock" /><span><b>We are verifying your account.</b> You can look around; actions unlock once approved, usually within a day.</span><Link href={href} className="btn sec sm">Details</Link></div>;
  return <div className="vbanner"><Icon n="shield" /><span><b>Verify your account to start.</b> {me.role === 'creator' ? 'Add your photo and channel, then send it to our team.' : 'Add your business details, then send them to our team.'}</span><Link href={href} className="btn sm">Verify now</Link></div>;
}

const PORTAL: Record<Me['role'], { icon: string; text: string }> = {
  admin: { icon: 'shield', text: 'Admin console' },
  creator: { icon: 'person', text: 'Creator space' },
  brand: { icon: 'building', text: 'Brand space' },
};

/** Does this nav link point at the page we are on? Query parts must match too, so sub-tabs light up correctly. */
/** Every nav link on the current shell, so a longer, more exact link wins over its parent. */
let navHrefs: string[] = [];
function useIsOn() {
  const path = usePathname();
  const params = useSearchParams();
  return (href: string, opts?: { whole?: boolean; fallback?: boolean }) => {
    const [p, q] = href.split('?');
    const pathOk = opts?.whole === false ? path.startsWith(p) : p.split('/').length <= 2 ? path === p : path === p || path.startsWith(`${p}/`);
    if (!pathOk) return false;
    if (navHrefs.some((h) => h.length > p.length && h.startsWith(`${p}/`) && (path === h || path.startsWith(`${h}/`)))) return false;
    if (!q) return true;
    const want = new URLSearchParams(q);
    for (const [k, v] of want) if ((params.get(k) ?? '') !== v) return !!opts?.fallback && !params.get(k);
    return true;
  };
}

/** Phones get four tabs within thumb reach and a More sheet with everything else, including sign out. */
function MobileNav({ nav, on, onSignOut, me, onTheme }: { nav: NavGroup[]; on: (h: string) => boolean; onSignOut: () => void; me: Me; onTheme: () => void }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => { setOpen(false); }, [path]);
  const all = nav.flatMap((g) => g.items);
  const tabs = (all.some((i) => i.tab) ? all.filter((i) => i.tab) : all).slice(0, 4);
  const moreBadge = all.filter((i) => !tabs.includes(i)).reduce((s, i) => s + (i.badge ?? 0), 0);
  const moreOn = !tabs.some((t) => on(t.href)) ;
  return (
    <>
      <nav className="mnav isl" aria-label="Main">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} className={on(t.href) ? 'on' : ''} aria-current={on(t.href) ? 'page' : undefined}>
            <span className="ic"><Icon n={t.icon} />{t.badge ? <span className="dot">{t.badge > 9 ? '9+' : t.badge}</span> : null}</span>{t.label}
          </Link>))}
        <button type="button" className={moreOn ? 'on' : ''} aria-expanded={open} onClick={() => setOpen(true)}>
          <span className="ic"><Icon n="menu" />{moreBadge ? <span className="dot">{moreBadge > 9 ? '9+' : moreBadge}</span> : null}</span>More
        </button>
      </nav>
      {open && (
        <div className="sheet-bg" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-label="All pages" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-h"><Avatar role={me.role} name={me.displayName} size={40} src={me.avatarUrl} /><div><b>{me.displayName}</b><small className="mut">{me.email}</small></div><button className="x" aria-label="Close" onClick={() => setOpen(false)}><Icon n="x" /></button></div>
            {nav.map((g, gi) => (
              <div key={gi} className="sheet-g">{g.label && <small>{g.label}</small>}
                {g.items.map((i) => <Link key={i.href} href={i.href} className={on(i.href) ? 'on' : ''}><Icon n={i.icon} />{i.label}{i.badge ? <span className="badge">{i.badge}</span> : null}</Link>)}
              </div>))}
            <div className="sheet-g sheet-theme"><small>Theme</small><ThemeSwitch inline current={me.theme} onSaved={onTheme} /></div>
            <button className="btn sec" onClick={onSignOut}><Icon n="out" />Sign out</button>
          </div>
        </div>)}
    </>
  );
}

/** Tables become stacked cards on phones. Each cell gets its column name so the stacked view keeps its labels. */
function useStackedTables(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const label = () => document.querySelectorAll<HTMLTableElement>('.main table.tbl').forEach((t) => {
      const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent?.trim() ?? '');
      t.querySelectorAll('tbody tr').forEach((tr) => [...tr.children].forEach((td, i) => { if (heads[i] && td.getAttribute('data-label') !== heads[i]) td.setAttribute('data-label', heads[i]!); }));
    });
    label();
    const mo = new MutationObserver(() => label());
    const main = document.getElementById('main');
    if (main) mo.observe(main, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [ready]);
}

function ShellInner({ role, nav, children, foot }: { role: Me['role']; nav: NavGroup[]; children: ReactNode; foot?: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  navHrefs = nav.flatMap((g) => g.items.flatMap((i) => [i.href.split('?')[0]!, ...(i.children ?? []).map((c) => c.href.split('?')[0]!)]));
  const on = useIsOn();
  const [me, setMe] = useState<Me | null>(null);

  const load = useCallback(() => {
    api<{ user: Me }>('/auth/me')
      .then(({ user }) => {
        if (user.role !== role) router.replace(`/${user.role}`);
        else setMe(user);
      })
      .catch(() => router.replace('/login'));
  }, [role, router]);
  useEffect(() => { load(); }, [load]);
  useStackedTables(!!me);
  useEffect(() => (me ? installPrefetch(me.role) : undefined), [me]);
  // The theme belongs to the dashboard only: leaving it (sign out, home page) goes back to green.
  useEffect(() => { if (me) applyTheme(me.theme); }, [me?.theme]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { delete document.documentElement.dataset.theme; }, []);
  const signOut = async () => { await api('/auth/logout', { method: 'POST', body: {} }).catch(() => {}); clearApiCache(); router.replace('/login'); };

  // Where are we? Used for the breadcrumb and the browser tab title.
  let crumb: string[] = [];
  for (const g of nav) for (const it of g.items) {
    const kid = it.children?.find((c, i) => on(c.href, { fallback: i === 0 }));
    const here = it.children ? on(it.href.split('?')[0]) : on(it.href);
    if (here && crumb.length === 0) crumb = [...(g.label ? [g.label] : []), it.label, ...(kid && it.children!.length > 1 ? [kid.label] : [])];
  }
  if (crumb.length === 0) for (const g of nav) for (const it of g.items) if (crumb.length === 0 && on(it.href.split('?')[0])) crumb = [...(g.label ? [g.label] : []), it.label];
  const title = crumb[crumb.length - 1] ?? 'Dashboard';
  useEffect(() => { document.title = `${title} · CreatorPayin`; }, [title, path]);
  if (!me) return <PageLoading />;

  return (
    <div className="app">
      <nav className="side isl" aria-label="Main">
        <div className="logo"><LogoMark />CreatorPayin</div>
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
          <ThemeSwitch current={me.theme} onSaved={load} />
          {role !== 'admin' && <Bell />}
          {role === 'admin' && <IstClock />}
          <div className="who">
            <Avatar role={role} name={me.displayName} size={38} src={me.avatarUrl} />
            <div><b>{me.displayName}</b><small>{role === 'admin' ? 'Administrator' : role === 'creator' ? 'Creator account' : 'Brand account'}</small></div>
          </div>
          <button className="btn sec sm signout" onClick={signOut}>
            <Icon n="out" />Sign out
          </button>
        </header>
        <VerifyBanner me={me} />
        <MeCtx.Provider value={{ me, reload: load }}>{children}</MeCtx.Provider>
        <MobileNav nav={nav} on={(h) => on(h.split('?')[0]!)} onSignOut={signOut} me={me} onTheme={load} />
      </div>
    </div>
  );
}

/** Live India time for the admin: payouts, deadlines and the window all run on IST. Rendered after mount to avoid a server/client mismatch. */
function IstClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  if (!now) return <div className="istclock" aria-hidden="true" />;
  const f = (o: Intl.DateTimeFormatOptions) => now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...o });
  return (
    <div className="istclock" role="timer" aria-label={`India time ${f({ weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}`}>
      <span className="ic-cal"><Icon n="clock" /></span>
      <span className="ic-t"><b>{f({ hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }).toUpperCase()}</b><small>{f({ weekday: 'short' })}, {f({ day: 'numeric', month: 'short', year: 'numeric' })}, IST</small></span>
    </div>
  );
}

export function Shell(props: { role: Me['role']; nav: NavGroup[]; children: ReactNode; foot?: ReactNode }) {
  return <Suspense fallback={<PageLoading />}><ShellInner {...props} /></Suspense>;
}
