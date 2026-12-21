'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, errorText } from './api';

export interface Me {
  id: string; role: 'creator' | 'brand' | 'admin'; email: string; displayName: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended'; submittedAt?: string | null; avatarUrl?: string | null; reason?: string | null;
}

export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (path === null) return;
    const mine = ++seq.current;
    try {
      const d = await api<T>(path);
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

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, bad?: boolean) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, bad }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), bad ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`toast${t.bad ? ' bad' : ''}`}>{t.text}</div>)}
      </div>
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
