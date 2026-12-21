#!/usr/bin/env node
/**
 * Fills a STAGING site with realistic demo data through the normal API, so every admin,
 * brand and creator screen has something to show. Needs Node 20+. Safe to run twice.
 *
 *   BASE=https://app.example.com ADMIN_EMAIL=you@x.com ADMIN_PASSWORD=... node deploy/demo-seed.mjs --yes
 *
 * Needs simulated payments (PAYMENTS_MODE=fake). Never run this against a real customer site:
 * it creates fake accounts (@demo.rj.test, password DemoPassw0rd!) and fake money.
 * Run it from your own computer (not the server) so the tracked visits come from a real IP.
 */
const BASE = (process.env.BASE ?? '').replace(/\/$/, '');
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!BASE || !ADMIN_EMAIL || !ADMIN_PASSWORD || !process.argv.includes('--yes')) {
  console.error('Set BASE, ADMIN_EMAIL, ADMIN_PASSWORD and pass --yes. Read the header of this file first.'); process.exit(1);
}
const PW = 'DemoPassw0rd!';
const day = (n) => new Date(Date.now() + n * 864e5).toISOString();
async function call(method, path, body, cookie) {
  const r = await fetch(`${BASE}/api${path}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* empty body */ }
  return { status: r.status, j, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] };
}
const must = (r, what) => { if (r.status >= 400) throw new Error(`${what} failed: ${r.status} ${JSON.stringify(r.j)}`); return r; };
const say = (s) => console.log(s);

// The API may still be starting (right after a restart): wait up to a minute for it.
for (let i = 0; ; i++) {
  const h = await fetch(`${BASE}/api/plans`).then((r) => r.ok).catch(() => false);
  if (h) break;
  if (i === 30) { console.error(`The API at ${BASE}/api is not answering. Check: docker compose -f docker-compose.prod.yml --env-file .env.prod logs api --tail 40`); process.exit(4); }
  if (i === 0) console.log('Waiting for the API to start...');
  await new Promise((r) => setTimeout(r, 2000));
}
const admin = must(await call('POST', '/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD }), 'admin sign-in').cookie;

const listOf = async (role) => { const j = (await call('GET', `/admin/users?role=${role}`, null, admin)).j; return j.rows ?? j; };
// Finished runs leave campaigns behind; a run that stopped early (for example at the sign-up limit) just carries on.
const nw = (await listOf('brand')).find((x) => x.email === 'northwind@demo.rj.test');
if (nw && Number(nw.campaigns) > 0) { console.log('Demo data is already here (northwind has campaigns). Checking the extra activity...'); await import('./demo-more.mjs'); process.exit(0); }

// ---- people ----
const people = {};
async function person(key, kind, o, decision = 'approve', reason) {
  const email = `${key}@demo.rj.test`;
  const had = (await listOf(kind)).find((x) => x.email === email);
  const r = had ? { status: 409 } : await call('POST', `/auth/register/${kind}`, { acceptTerms: true, password: PW, email, ...o });
  if (r.status === 429) {
    console.error(`\nStopped at ${key}: the site allows 10 sign-ups an hour from one address.\nRestart the API to clear it (docker compose -f docker-compose.prod.yml --env-file .env.prod restart api), then run this again. It continues where it stopped.`);
    process.exit(3);
  }
  if (!had && r.status >= 300) throw new Error(`sign-up of ${key} failed: ${r.status} ${JSON.stringify(r.j)}`);
  if (r.status < 300) {
    // Staging shows sign-up codes on screen (SHOW_EMAIL_CODES=true); use it so waiting accounts appear in Registrations.
    if (r.j.testCode && !decision) await call('POST', '/auth/verify-email', { email, code: r.j.testCode });
    if (decision) must(await call('POST', `/admin/users/${r.j.id}/decision`, decision === 'reject' ? { decision, reason } : { decision }, admin), `${decision} ${key}`);
  }
  const u = (await listOf(kind)).find((x) => x.email === email);
  people[key] = { id: u.id, email, cookie: '' };
  if (u.status === 'approved') people[key].cookie = (await call('POST', '/auth/login', { email, password: PW })).cookie;
  return people[key];
}
const ch = (platform, handle, followers) => [{ platform, url: `https://${platform.toLowerCase()}.com/${handle}`, followers }];
await person('asha', 'creator', { displayName: 'Asha Kumar', city: 'Pune', niches: ['jobs', 'tech'], languages: ['English', 'Hindi'], channels: ch('Instagram', 'asha.k', 48200) });
await person('ravi', 'creator', { displayName: 'Ravi Teja', city: 'Hyderabad', niches: ['education', 'finance'], languages: ['Telugu', 'English'], channels: ch('YouTube', '@raviteja', 120000) });
await person('kiran', 'creator', { displayName: 'Kiran Shetty', city: 'Mangaluru', niches: ['food', 'lifestyle'], languages: ['Kannada', 'English'], channels: ch('Instagram', 'kiran.eats', 22800) });
await person('divya', 'creator', { displayName: 'Divya Menon', city: 'Kochi', niches: ['jobs', 'education'], languages: ['Malayalam', 'English'], channels: ch('Instagram', 'divya.careers', 9400) });
await person('meena', 'creator', { displayName: 'Meena Iyer', city: 'Chennai', niches: ['fashion'], channels: ch('Instagram', 'meena.styles', 5100) });
await person('ravindra', 'creator', { displayName: 'Ravindra Rao', city: 'Vijayawada', niches: ['news'], channels: ch('YouTube', '@ravindranews', 15000) }, null);
await person('tarun', 'creator', { displayName: 'Tarun Bose', city: 'Kolkata', niches: ['gaming'], channels: ch('YouTube', '@tarungames', 3000) }, 'reject', 'Channel links do not match the details given.');
await person('northwind', 'brand', { displayName: 'Meera Nair', businessName: 'Northwind Careers', website: 'https://northwind.example', gstin: '29ABCDE1234F1Z5', businessType: 'Recruitment', address: '12 MG Road, Bengaluru 560001' });
await person('brightpath', 'brand', { displayName: 'Sam Joseph', businessName: 'BrightPath Academy', website: 'https://brightpath.example', businessType: 'Education' });
await person('greenleaf', 'brand', { displayName: 'Anil Kapoor', businessName: 'Greenleaf Foods', website: 'https://greenleaf.example', gstin: '27AAACG1234H1ZP', businessType: 'Food and beverage', address: '4 Park Street, Mumbai 400001' });
await person('urbannest', 'brand', { displayName: 'Pooja Shah', businessName: 'UrbanNest Realty', website: 'https://urbannest.example', businessType: 'Real estate' }, null);
const about = {
  asha: [3200, 'Students and freshers in Pune and Mumbai who follow me for job alerts and interview tips.'],
  ravi: [21000, 'Telugu-speaking college students and young professionals, mostly Hyderabad and Vijayawada.'],
  kiran: [4100, 'Food lovers in coastal Karnataka, 18 to 34, who watch reels about local places.'],
  divya: [1600, 'Kerala graduates looking for their first job, many in Kochi and Thiruvananthapuram.'],
  meena: [900, 'Young women in Chennai interested in everyday fashion.'],
};
for (const [k, [avgViews, audienceNotes]] of Object.entries(about)) if (people[k]?.cookie) await call('PUT', '/me/profile', { avgViews, audienceNotes, phone: '9876500000' }, people[k].cookie);
for (const [k, s] of [['asha', 85], ['ravi', 70], ['kiran', 55], ['divya', 40], ['meena', 30]]) await call('PUT', `/admin/creators/${people[k].id}/profile-strength`, { strength: s }, admin);
if (people.meena.cookie) await call('POST', `/admin/users/${people.meena.id}/suspend`, { reason: 'Reported for buying fake followers.' }, admin);
say('people ok');

// ---- plans and money ----
const plans = (await call('GET', '/plans')).j.plans;
let fake = true;
for (const [k, plan] of [['northwind', 'Growth'], ['brightpath', 'Starter'], ['greenleaf', 'Business']]) {
  const o = must(await call('POST', '/brand/plan/purchase', { planId: plans.find((p) => p.name === plan).id }, people[k].cookie), `${k} plan`).j;
  const c = await call('POST', '/brand/payments/dev-confirm', { orderId: o.gatewayOrderId }, people[k].cookie);
  if (c.status === 404) { fake = false; break; }
}
if (!fake) { console.error('Simulated payments are off on this site (PAYMENTS_MODE is not fake), so brands cannot get wallet credit. People were created; stopping before campaigns.'); process.exit(2); }
say('plans ok');

// ---- campaigns ----
async function camp(brand, o) { const r = await call('POST', '/brand/campaigns', { category: 'jobs', ...o }, people[brand].cookie); return r.status < 300 ? r.j.id : null; }
const tasksNow = async () => (await call('GET', '/admin/tasks?status=all', null, admin)).j;
async function approve(id, rewardPaise, days = 12) { must(await call('POST', `/admin/campaigns/${id}/decision`, { decision: 'approve', rewardPaise, deadlineAt: day(days) }, admin), 'approve campaign'); return (await tasksNow()).find((t) => t.campaignId === id) ?? (await call('GET', '/admin/tasks?status=posted', null, admin)).j.find((t) => t.campaignId === id); }
async function assign(task, who) {
  let r = await call('POST', `/admin/tasks/${task.id}/assign`, { creatorId: people[who].id }, admin);
  if (r.status === 409 || r.status === 400) r = await call('POST', `/admin/tasks/${task.id}/assign`, { creatorId: people[who].id, override: true, reason: 'Demo data' }, admin);
  return must(r, 'assign').j.code;
}
const c = {
  t1: await camp('northwind', { title: 'Hiring: customer support team', targetUrl: 'https://northwind.example/careers', viewsTarget: 500, budgetPaise: 30000 }),
  t2: await camp('northwind', { title: 'Walk-in drive in Pune this Saturday', targetUrl: 'https://northwind.example/walk-in', viewsTarget: 800, budgetPaise: 50000 }),
  t3: await camp('brightpath', { title: 'Weekend coding bootcamp', targetUrl: 'https://brightpath.example/bootcamp', category: 'education', viewsTarget: 500, budgetPaise: 40000 }),
  t4: await camp('greenleaf', { title: 'Delivery partners wanted', targetUrl: 'https://greenleaf.example/join', viewsTarget: 1000, budgetPaise: 60000 }),
  t5: await camp('greenleaf', { title: 'Kitchen staff openings', targetUrl: 'https://greenleaf.example/kitchen', category: 'food', viewsTarget: 600, budgetPaise: 36000 }),
  pend1: await camp('northwind', { title: 'Campus hiring 2027', targetUrl: 'https://northwind.example/campus', viewsTarget: 2000, budgetPaise: 120000 }),
  pend2: await camp('brightpath', { title: 'Scholarship test registrations', targetUrl: 'https://brightpath.example/scholarship', category: 'education', viewsTarget: 600, budgetPaise: 30000 }),
  bad: await camp('brightpath', { title: 'Lose weight in 3 days', targetUrl: 'https://brightpath.example/diet', category: 'other', viewsTarget: 500, budgetPaise: 25000 }),
};
if (c.bad) must(await call('POST', `/admin/campaigns/${c.bad}/decision`, { decision: 'reject', reason: 'Misleading health claim. Please change the wording and send again.' }, admin), 'reject campaign');
const codes = {};
const k1 = c.t1 && await approve(c.t1, 22000, 10); if (k1) codes.t1 = await assign(k1, 'asha');
const k2 = c.t2 && await approve(c.t2, 36000, 14); if (k2) codes.t2 = await assign(k2, 'asha');
const k3 = c.t3 && await approve(c.t3, 30000, 9); if (k3) codes.t3 = await assign(k3, 'ravi');
if (c.t4) await approve(c.t4, 42000, 15);
const k5 = c.t5 && await approve(c.t5, 25000, 11); if (k5) codes.t5 = await assign(k5, 'kiran');
say('campaigns and tasks ok');

// ---- tracked visits (from this computer, so country lookups behave like real traffic) ----
const mine = async (who) => (await call('GET', '/creator/tasks', null, people[who].cookie)).j;
const link = async (who, code) => (await mine(who)).find((t) => t.link?.endsWith(code))?.link;
async function visits(url, n, seedOffset) {
  const hit = (i, ua) => fetch(url, { redirect: 'manual', headers: { 'user-agent': ua ?? `Mozilla/5.0 (Linux; Android ${8 + (i % 6)}; Demo ${seedOffset}-${i}) Chrome/120 Mobile Safari/537.36`, 'x-forwarded-for': `49.${(i + seedOffset) % 250}.${Math.floor(i / 250) + 1}.${(i * 7) % 250}` } }).catch(() => null);
  for (let i = 1; i <= n; i += 25) await Promise.all(Array.from({ length: Math.min(25, n - i + 1) }, (_, k) => hit(i + k)));
  await hit(1); await hit(2); await hit(900001, 'Googlebot/2.1'); await hit(900002, 'curl/8.0');
}
for (const [who, key, n] of [['asha', 't1', 520], ['asha', 't2', 330], ['ravi', 't3', 520], ['kiran', 't5', 170]]) {
  if (!codes[key]) continue; const u = await link(who, codes[key]); if (u) await visits(u, n, key.charCodeAt(1)); }
say('visits ok');

// ---- claims ----
const claimTask = async (who, key) => { const t = (await mine(who)).find((x) => x.link?.endsWith(codes[key])); return t ? call('POST', `/creator/tasks/${t.taskId ?? t.id}/claim`, {}, people[who].cookie) : null; };
await claimTask('asha', 't1'); await claimTask('ravi', 't3');
const claims = (await call('GET', '/admin/claims', null, admin)).j; const list = claims.claims ?? claims;
const ashaClaim = list.find((x) => x.creatorId === people.asha.id && /customer support/.test(x.title));
if (ashaClaim) must(await call('POST', `/admin/claims/${ashaClaim.id}/decision`, { decision: 'approve' }, admin), 'approve claim');
say('claims ok (one approved, one left waiting)');

// ---- payouts and refunds (window opened for a moment, then put back to the 24th and 25th) ----
const settings = (await call('GET', '/admin/settings', null, admin)).j;
const was = (k) => (settings.find((s) => s.key === k) ?? {}).value;
const [ws, we] = [was('settlement_window_start_day') ?? 24, was('settlement_window_end_day') ?? 25];
const minWas = was('min_creator_redemption_paise') ?? 50000;
await call('PUT', '/admin/settings/min_creator_redemption_paise', { value: 10000, reason: 'Demo data' }, admin);
const d = new Date().getDate(); const open = Math.min(d, 27);
await call('PUT', '/admin/settings/settlement_window_start_day', { value: open, reason: 'Demo data' }, admin);
await call('PUT', '/admin/settings/settlement_window_end_day', { value: open + 1, reason: 'Demo data' }, admin);
const bank = { method: 'bank', accountName: 'Demo Account', accountNumber: '123456789012', ifsc: 'HDFC0001234', bankName: 'HDFC Bank' };
await call('PUT', '/me/payout-details', { method: 'upi', upiId: 'asha@okhdfc' }, people.asha.cookie);
for (const k of ['northwind', 'greenleaf']) await call('PUT', '/me/payout-details', bank, people[k].cookie);
const reqRed = async (who, amountPaise) => (await call('POST', '/me/redemptions', { amountPaise }, people[who].cookie)).j?.id;
const dec = (id, body) => id && call('POST', `/admin/redemptions/${id}/decision`, body, admin);
const a1 = await reqRed('asha', 10000); await dec(a1, { decision: 'approve' }); if (a1) await call('POST', `/admin/redemptions/${a1}/paid`, { reference: 'UTR402112345678' }, admin);
await reqRed('asha', 10000);
const n1 = await reqRed('northwind', 100000); await dec(n1, { decision: 'approve' }); if (n1) await call('POST', `/admin/redemptions/${n1}/failed`, { reason: 'Bank rejected the transfer: wrong IFSC.' }, admin);
const n2 = await reqRed('northwind', 100000); await dec(n2, { decision: 'approve' });
const g1 = await reqRed('greenleaf', 200000); await dec(g1, { decision: 'reject', reason: 'Please ask for the amount after the running campaigns finish.' });
await reqRed('greenleaf', 200000);
await call('PUT', '/admin/settings/settlement_window_start_day', { value: ws, reason: 'Demo data finished' }, admin);
await call('PUT', '/admin/settings/settlement_window_end_day', { value: we, reason: 'Demo data finished' }, admin);
await call('PUT', '/admin/settings/min_creator_redemption_paise', { value: minWas, reason: 'Demo data finished' }, admin);
say(`payouts ok (window put back to ${ws} and ${we})`);

// ---- support ----
const t1 = await call('POST', '/support/tickets', { subject: 'My payout reference has not arrived', body: 'I was told the payout was marked paid but I cannot see it in my account yet.' }, people.asha.cookie);
if (t1.j?.id) await call('POST', `/support/tickets/${t1.j.id}/reply`, { body: 'It was sent with reference UTR402112345678. UPI credits can take up to a working day. Tell us if it is still missing tomorrow.' }, admin);
await call('POST', '/support/tickets', { subject: 'Change the GST details on my invoice', body: 'Our registered address changed last month. How do we update it?' }, people.greenleaf.cookie);
await call('POST', '/support/tickets', { subject: 'How is my reliability score worked out?', body: 'It dropped after my last task and I would like to understand why.' }, people.divya.cookie);
say('support ok');

say(`\nDone. Sign in as any demo account with password ${PW}:\n  creators: asha, ravi, kiran, divya @demo.rj.test\n  brands: northwind, brightpath, greenleaf @demo.rj.test\n  waiting for review: ravindra (creator), urbannest (brand)`);

// Extra tasks, claims and payouts in every state (needs ENABLE_TEST_TOOLS=true; skipped politely if off).
say('\nAdding extra demo activity...');
await import('./demo-more.mjs');
