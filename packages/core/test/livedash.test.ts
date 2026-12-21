import { describe, expect, it } from 'vitest';
import { creatorDashboard, brandDashboard, earningNow, paceOf, type SessionUser } from '../src/index.js';

const now = new Date('2026-12-21T12:00:00Z');
const inDays = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString();
const run = { viewsTarget: 1000, minDeliveryPct: 30, status: 'in_progress', startedAt: inDays(-3) };

describe('pace of a running task', () => {
  it('is ahead when the recent rate reaches the target in time', () => {
    const p = paceOf({ ...run, eligibleViews: 600, deadlineAt: inDays(5) }, 300, now);
    expect(p.state).toBe('ahead'); expect(p.ratePerDay).toBe(100); expect(p.needPerDay).toBe(80); expect(p.projectedPct).toBe(110);
  });
  it('is close when it will pass the minimum but not the target', () => {
    expect(paceOf({ ...run, eligibleViews: 200, deadlineAt: inDays(4) }, 150, now).state).toBe('close');
  });
  it('is behind when it will miss the minimum', () => {
    expect(paceOf({ ...run, eligibleViews: 50, deadlineAt: inDays(2) }, 30, now).state).toBe('behind');
  });
  it('is waiting before the first counted view, and done at the target', () => {
    expect(paceOf({ ...run, eligibleViews: 0, deadlineAt: inDays(5) }, 0, now).state).toBe('waiting');
    expect(paceOf({ ...run, eligibleViews: 1000, deadlineAt: inDays(5) }, 10, now).state).toBe('done');
  });
  it('does not over-count a task that started a few hours ago', () => {
    const p = paceOf({ ...run, startedAt: inDays(-0.5), eligibleViews: 100, deadlineAt: inDays(5) }, 100, now);
    expect(p.ratePerDay).toBe(200);
  });
});

describe('earning if the task ended now', () => {
  it('pays nothing below the minimum and the delivered share above it', () => {
    expect(earningNow(30000, 299, 1000, 30)).toBe(0);
    expect(earningNow(30000, 300, 1000, 30)).toBe(9000);
    expect(earningNow(30000, 1500, 1000, 30)).toBe(30000);
  });
});

describe('who can see each dashboard', () => {
  const u = (role: 'creator' | 'brand' | 'admin') => ({ id: '00000000-0000-4000-8000-000000000000', role, email: 'x@example.test', displayName: 'X', status: 'approved' }) as SessionUser;
  it('refuses the wrong role before touching the database', async () => {
    await expect(creatorDashboard(null as never, u('brand'), '')).rejects.toThrow();
    await expect(brandDashboard(null as never, u('creator'))).rejects.toThrow();
  });
});
