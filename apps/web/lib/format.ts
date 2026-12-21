export const inr = (paise: number | null | undefined) => {
  const p = paise ?? 0;
  const whole = p % 100 === 0;
  return `₹${(p / 100).toLocaleString('en-IN', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
};

export const num = (n: number | null | undefined) => (n ?? 0).toLocaleString('en-IN');

export const date = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—';

export const dateTime = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—';

export const rupeesToPaise = (v: string) => Math.round(parseFloat(v.replace(/,/g, '')) * 100);
export const paiseToRupees = (p: number) => String(p / 100);

/** "5 days left", "Due today", "Ended": how long a task or plan has, in words. */
export function daysLeft(d: string | Date): { text: string; tone: 'neutral' | 'warn' | 'bad' } {
  const n = Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);
  if (n < 0) return { text: 'Ended', tone: 'bad' };
  if (n === 0) return { text: 'Due today', tone: 'warn' };
  return { text: n === 1 ? '1 day left' : `${n} days left`, tone: n <= 3 ? 'warn' : 'neutral' };
}

/** Money-out requests open on set days each month (India time; 24th and 25th unless an admin changes it). Gives the state and the next opening. */
export function payoutWindow(now = new Date(), start = 24, end = 25): { open: boolean; days: number; on: Date } {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const day = ist.getUTCDate(), y = ist.getUTCFullYear(), m = ist.getUTCMonth();
  if (day >= start && day <= end) return { open: true, days: 0, on: new Date(Date.UTC(y, m, start)) };
  const target = Date.UTC(y, day > end ? m + 1 : m, start);
  return { open: false, days: Math.round((target - Date.UTC(y, m, day)) / 86_400_000), on: new Date(target) };
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "12 Dec": for feeds. */
export function ago(d: string | Date): string {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return 'yesterday';
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** 1,240 -> 1.2K, 3,40,000 -> 3.4L, 1,20,00,000 -> 1.2Cr. Indian short forms for follower counts. */
export const compact = (n: number | null | undefined) => {
  const v = n ?? 0;
  if (v >= 1e7) return `${+(v / 1e7).toFixed(1)}Cr`;
  if (v >= 1e5) return `${+(v / 1e5).toFixed(1)}L`;
  if (v >= 1e3) return `${+(v / 1e3).toFixed(1)}K`;
  return String(v);
};

/** 1st, 2nd, 3rd, 24th. */
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
