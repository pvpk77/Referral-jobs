import { DomainError } from '@rj/core';

/**
 * Small in-memory limiter for sign-in, sign-up and reset routes. It lives in one API process, which is how we deploy.
 * Off under NODE_ENV=test unless RATE_LIMIT=on; set RATE_LIMIT=off to switch it off elsewhere (local demos).
 */
const hits = new Map<string, number[]>();
const enabled = () => process.env.RATE_LIMIT === 'on' || (process.env.RATE_LIMIT !== 'off' && process.env.NODE_ENV !== 'test');

function recent(key: string, windowMs: number): number[] {
  const cut = Date.now() - windowMs;
  const arr = (hits.get(key) ?? []).filter((t) => t > cut);
  if (hits.size > 20000) for (const [k, v] of hits) if (!v.length || v[v.length - 1]! < cut - 3_600_000) hits.delete(k);
  return arr;
}

export const rate = {
  /** Throws 429 once `max` events were recorded for this key inside the window. */
  check(key: string, max: number, windowMs: number): void {
    if (!enabled()) return;
    const arr = recent(key, windowMs);
    hits.set(key, arr);
    if (arr.length >= max) throw new DomainError('too_many_requests', 'Too many attempts. Wait a few minutes and try again.', 429);
  },
  record(key: string, windowMs: number): void {
    if (!enabled()) return;
    const arr = recent(key, windowMs); arr.push(Date.now()); hits.set(key, arr);
  },
  clear(key: string): void { hits.delete(key); },
  reset(): void { hits.clear(); },
};
