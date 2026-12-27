'use client';
import { flushSync } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, errorText, setClosing } from './api';

export interface Me {
  id: string; role: 'creator' | 'brand' | 'admin'; email: string; displayName: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended'; submittedAt?: string | null; avatarUrl?: string | null; reason?: string | null;
  theme?: 'green' | 'purple' | 'blue';
}

/* ---------- Shared response cache: pages open instantly with what was last loaded, then refresh. ---------- */
const cache = new Map<string, { data: unknown; at: number }>();
const inflight = new Map<string, Promise<unknown>>();
const FRESH_MS = 20_000;

function fetchInto<T>(path: string): Promise<T> {
  const running = inflight.get(path);
  if (running) return running as Promise<T>;
  const p = api<T>(path).then((d) => { cache.set(path, { data: d, at: Date.now() }); return d; }).finally(() => inflight.delete(path));
  inflight.set(path, p);
  return p;
}

/** Starts loading a page's data before it is opened (on hover or touch of a link). Quietly ignores errors. */
export function prefetchApi(paths: string[]) {
  for (const path of paths) {
    const c = cache.get(path);
    if (c && Date.now() - c.at < FRESH_MS) continue;
    fetchInto(path).catch(() => {});
  }
}
/** Forget everything loaded, on sign-out, so the next person never sees it. */
export function clearApiCache() { cache.clear(); inflight.clear(); }

export function useApi<T>(path: string | null) {
  const hit = path !== null ? (cache.get(path)?.data as T | undefined) : undefined;
  const [data, setData] = useState<T | null>(hit ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(path !== null && hit === undefined);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (path === null) return;
    const mine = ++seq.current;
    const c = cache.get(path);
    if (c && mine === seq.current) setData(c.data as T);
    try {
      // A prefetch already in flight is reused instead of asking twice.
      const d = await fetchInto<T>(path);
      if (mine === seq.current) { setData(d); setError(null); }
    } catch (e) {
      if (mine === seq.current) setError(errorText(e));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => { void load(); }, [load]);
  return { data, error, loading, reload: load };
}

interface ToastItem { id: number; text: string; bad?: boolean }
const ToastCtx = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

/* ---------- Decisions that take effect after a short Undo window ---------- */
export interface Deferred {
  /** The item the decision is about; it is hidden from lists until the decision is saved or undone. */
  id: string;
  /** What happened, in a few words: "Claim approved". */
  label: string;
  /** Sends the decision. Runs when the Undo window ends, or at once if the page is closing. */
  commit: () => Promise<unknown>;
  /** Reloads whatever shows the item, after the decision is saved. */
  after?: () => unknown;
}
interface PendingItem extends Deferred { key: number; until: number; timer: ReturnType<typeof setTimeout> }
const UNDO_MS = 5000;
const DeferCtx = createContext<{ hidden: ReadonlySet<string>; defer: (d: Deferred) => void }>({ hidden: new Set(), defer: () => {} });
/** `hidden` holds items whose decision is waiting out its Undo window; leave them out of lists. */
export const useDeferred = () => useContext(DeferCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [pending, setPending] = useState<PendingItem[]>([]);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const live = useRef(new Map<number, PendingItem>());
  const push = useCallback((text: string, bad?: boolean) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, bad }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), bad ? 6000 : 3500);
  }, []);
  const unhide = useCallback((id: string) => setHidden((h) => { const n = new Set(h); n.delete(id); return n; }), []);
  const drop = useCallback((key: number) => { live.current.delete(key); setPending((x) => x.filter((p) => p.key !== key)); }, []);
  const send = useCallback(async (p: PendingItem) => {
    drop(p.key);
    try {
      await p.commit();
      window.dispatchEvent(new Event('rj:changed'));
      await p.after?.();
    } catch (e) { push(`${p.label} could not be saved. ${errorText(e)}`, true); }
    finally { unhide(p.id); }
  }, [drop, push, unhide]);
  const defer = useCallback((d: Deferred) => {
    const key = Date.now() + Math.random();
    const item: PendingItem = { ...d, key, until: Date.now() + UNDO_MS, timer: setTimeout(() => { const p = live.current.get(key); if (p) void send(p); }, UNDO_MS) };
    live.current.set(key, item);
    const apply = () => { setHidden((h) => new Set(h).add(d.id)); setPending((x) => [...x, item]); };
    // Where the browser supports it, the card fades out and the list closes up smoothly.
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) doc.startViewTransition(() => flushSync(apply));
    else apply();
  }, [send]);
  const undo = (key: number) => { const p = live.current.get(key); if (!p) return; clearTimeout(p.timer); drop(key); unhide(p.id); };
  // Closing the tab or leaving the site sends waiting decisions straight away.
  useEffect(() => {
    const flush = () => { if (!live.current.size) return; setClosing(true); for (const p of [...live.current.values()]) { clearTimeout(p.timer); void send(p); } setClosing(false); };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [send]);
  return (
    <ToastCtx.Provider value={push}>
      <DeferCtx.Provider value={{ hidden, defer }}>
        {children}
        <div className="toasts" role="status" aria-live="polite">
          {pending.map((p) => (
            <div key={p.key} className="toast undo">
              <span>{p.label}</span>
              <button onClick={() => undo(p.key)}>Undo</button>
              <i className="undo-bar" style={{ animationDuration: `${UNDO_MS}ms` }} />
            </div>))}
          {items.map((t) => <div key={t.id} className={`toast${t.bad ? ' bad' : ''}`}>{t.text}</div>)}
        </div>
      </DeferCtx.Provider>
    </ToastCtx.Provider>
  );
}

/** Runs an async action, shows the result as a toast, and reports whether it worked. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn: () => Promise<unknown>, done?: string): Promise<boolean> => {
    setBusy(true);
    try { await fn(); if (done) toast(done); if (typeof window !== 'undefined') window.dispatchEvent(new Event('rj:changed')); return true; }
    catch (e) { toast(errorText(e), true); return false; }
    finally { setBusy(false); }
  }, [toast]);
  return { run, busy };
}

/** The payout days set by the admin. Read once per page load; falls back to the 24th and 25th. */
let payoutDaysCache: Promise<{ startDay: number; endDay: number }> | null = null;
export function usePayoutDays() {
  const [d, setD] = useState({ startDay: 24, endDay: 25 });
  useEffect(() => {
    payoutDaysCache ??= api<{ payoutWindow: { startDay: number; endDay: number } }>('/config').then((c) => c.payoutWindow).catch(() => { payoutDaysCache = null; return { startDay: 24, endDay: 25 }; });
    let live = true; void payoutDaysCache.then((x) => { if (live) setD(x); }); return () => { live = false; };
  }, []);
  return d;
}
