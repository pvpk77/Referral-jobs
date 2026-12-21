import { prefetchApi } from './hooks';

/** The data each page loads first. Touching a link starts these requests, so the page opens filled in. */
const ROUTES: Record<string, string[]> = {
  '/admin': ['/admin/dashboard?period=week'],
  '/admin/registrations': ['/admin/users?status=pending'],
  '/admin/creators': ['/admin/users?role=creator'],
  '/admin/brands': ['/admin/users?role=brand'],
  '/admin/campaigns': ['/admin/campaigns?status=submitted', '/admin/campaigns/list?filter=all'],
  '/admin/tasks': ['/admin/tasks?status=all', '/admin/tasks?status=approved', '/admin/tasks?status=expired', '/admin/tasks/suggestions', '/admin/users?role=creator&status=approved'],
  '/admin/claims': ['/admin/claims', '/admin/users?role=creator'],
  '/admin/redemptions': ['/admin/redemptions?status=open', '/admin/redemptions?status=approved', '/admin/redemptions?status=paid', '/admin/redemptions?status=failed', '/admin/redemptions?status=rejected'],
  '/admin/settings': ['/admin/settings/view', '/admin/plans'],
  '/admin/support': ['/support/tickets'],
  '/creator': ['/creator/tasks', '/creator/earnings', '/me/profile', '/me/payout-details'],
  '/creator/earnings': ['/creator/statement', '/creator/earnings'],
  '/creator/leaderboard': ['/creator/leaderboard', '/creator/earnings'],
  '/creator/payouts': ['/creator/earnings', '/me/payout-details', '/me/redemptions', '/me/profile'],
  '/creator/profile': ['/me/profile', '/me/payout-details'],
  '/creator/support': ['/support/tickets'],
  '/brand': ['/brand/wallet', '/brand/campaigns'],
  '/brand/creators': ['/brand/creators?sort=best'],
  '/brand/campaigns/new': ['/brand/wallet', '/brand/creators?saved=1'],
  '/brand/invoices': ['/brand/invoices'],
  '/brand/payouts': ['/brand/wallet', '/me/payout-details', '/me/redemptions'],
  '/brand/plans': ['/plans', '/brand/wallet', '/auth/me'],
  '/brand/profile': ['/me/profile', '/me/payout-details'],
  '/brand/support': ['/support/tickets'],
};
const DETAIL: [RegExp, (m: RegExpMatchArray) => string[]][] = [
  [/^\/admin\/(creators|brands)\/([0-9a-f-]{36})$/, (m) => [`/admin/users/${m[2]}`]],
  [/^\/creator\/tasks\/([0-9a-f-]{36})$/, (m) => [`/creator/tasks/${m[1]}`]],
  [/^\/brand\/campaigns\/([0-9a-f-]{36})$/, (m) => ['/brand/campaigns', `/brand/campaigns/${m[1]}/stats`]],
  [/^\/brand\/creators\/([0-9a-f-]{36})$/, (m) => [`/brand/creators/${m[1]}`, '/brand/campaigns']],
  [/^\/brand\/invoices\/([0-9a-f-]{36})$/, (m) => [`/invoices/${m[1]}`]],
];

export function prefetchRoute(href: string, role: string) {
  let path: string;
  try { const u = new URL(href, window.location.origin); if (u.origin !== window.location.origin) return; path = u.pathname.replace(/\/$/, '') || '/'; } catch { return; }
  if (!path.startsWith(`/${role}`)) return; // only the signed-in role's own pages
  const list = ROUTES[path] ?? DETAIL.map(([re, f]) => { const m = path.match(re); return m ? f(m) : null; }).find(Boolean) ?? null;
  if (list) prefetchApi(list);
}

/** One listener for the whole app: pointer over, touch or keyboard focus on any link. Skipped on data saver. */
export function installPrefetch(role: string) {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return () => {};
  const seen = new Set<string>();
  const on = (e: Event) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || seen.has(a.href)) return;
    seen.add(a.href); setTimeout(() => seen.delete(a.href), 15_000);
    prefetchRoute(a.href, role);
  };
  document.addEventListener('pointerover', on, { passive: true });
  document.addEventListener('touchstart', on, { passive: true });
  document.addEventListener('focusin', on);
  return () => { document.removeEventListener('pointerover', on); document.removeEventListener('touchstart', on); document.removeEventListener('focusin', on); };
}
