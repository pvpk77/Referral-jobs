/** The settlement window: the 24th and 25th of every month, in Indian time. */
export function istParts(now: Date) {
  const ist = new Date(now.getTime() + 5.5 * 3600_000);
  return { year: ist.getUTCFullYear(), month: ist.getUTCMonth() + 1, day: ist.getUTCDate() };
}

export function isSettlementWindow(now: Date, startDay = 24, endDay = 25): boolean {
  const { day } = istParts(now);
  return day >= startDay && day <= endDay;
}
