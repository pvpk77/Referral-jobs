export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

/** While the page is closing, pending requests are sent with keepalive so they still arrive. */
let closing = false;
export const setClosing = (v: boolean) => { closing = v; };

/** Calls the API through the same-origin /api proxy so the session cookie is sent automatically. */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    keepalive: closing,
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: init.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: 'same-origin',
  });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  if (!res.ok) {
    const j = (json ?? {}) as { error?: string; message?: string; issues?: { path: string; message: string }[] };
    const detail = j.issues?.length ? j.issues.map((i) => `${i.path}: ${i.message}`).join(', ') : j.message;
    throw new ApiError(res.status, j.error ?? 'error', detail ?? 'Something went wrong. Try again.');
  }
  return json as T;
}

export const errorText = (e: unknown) => (e instanceof ApiError ? friendly(e) : 'Could not reach the server. Check your connection and try again.');

const FRIENDLY: Record<string, string> = {
  bad_credentials: 'Email or password is wrong.',
  pending_approval: 'Your account is waiting for admin approval. We will email you once it is reviewed.',
  email_taken: 'That email is already registered. Sign in instead.',
  insufficient_funds: 'Your wallet balance is too low. Top up and try again.',
  campaign_limit: 'Your plan has no campaign slots left. Upgrade to add more.',
  window_closed: 'Redemption requests are open on the 24th and 25th of each month.',
  no_payout_details: 'Add your bank or UPI details before requesting a payout.',
  request_open: 'You already have an open request. Wait for it to be decided.',
  below_minimum: 'That amount is below the minimum.',
  budget_too_low: 'The budget is too low for that many views.',
  invalid_reset_link: 'This reset link has expired or was already used.',
  weak_password: 'Use at least 10 characters, with letters and a number.',
  too_many_requests: 'Too many attempts. Wait a few minutes and try again.',
  target_not_reached: 'This task has not reached its view target yet.',
};
function friendly(e: ApiError) { return FRIENDLY[e.code] ?? e.message; }
