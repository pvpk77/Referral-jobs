/** Only http(s) addresses become links, so a stored "javascript:" address can never run when someone clicks it. */
export const safeHref = (u: unknown): string | undefined => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : undefined);
