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
