#!/usr/bin/env node
/**
 * More demo activity on top of deploy/demo-seed.mjs, so Tasks, Claims and Payouts have something in every state.
 * Staging only. Needs the demo accounts from demo-seed.mjs and ENABLE_TEST_TOOLS=true on the API (it adds views
 * and ends deadlines with the admin test tools instead of real visits). Runs once; a second run does nothing.
 *
 *   BASE=https://staging.example ADMIN_EMAIL=you@x.com ADMIN_PASSWORD=... node deploy/demo-more.mjs --yes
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
const users = async (role) => { const j = (await call('GET', `/admin/users?role=${role}`, null, admin)).j; return j.rows ?? j; };
const people = {};
for (const [k, role] of [['asha', 'creator'], ['ravi', 'creator'], ['kiran', 'creator'], ['divya', 'creator'], ['northwind', 'brand'], ['brightpath', 'brand'], ['greenleaf', 'brand']]) {
  const u = (await users(role)).find((x) => x.email === `${k}@demo.rj.test`);
  if (!u) { console.error(`${k}@demo.rj.test is missing. Run deploy/demo-seed.mjs first.`); process.exit(2); }
  people[k] = { id: u.id, cookie: (await call('POST', '/auth/login', { email: `${k}@demo.rj.test`, password: PW })).cookie };
}
// One brand sends its details for verification, so Registrations has someone in "To verify".
const nest = (await users('brand')).find((x) => x.email === 'urbannest@demo.rj.test');
if (nest && nest.status === 'pending' && !nest.submittedAt) {
  const c = (await call('POST', '/auth/login', { email: 'urbannest@demo.rj.test', password: PW })).cookie;
  await call('PUT', '/me/profile', { phone: '9845012345', contactName: 'Pooja Shah', address: '3rd floor, 21 Residency Road, Bengaluru 560025', gstin: '29AABCU9603R1ZM' }, c);
  const v = await call('POST', '/me/verification', {}, c);
  say(v.status < 300 ? 'UrbanNest Realty sent its details for verification' : `UrbanNest could not send its details: ${v.status} ${JSON.stringify(v.j)}`);
}

const before = (await call('GET', '/admin/tasks?status=all', null, admin)).j;
if (JSON.stringify(before ?? '').includes('Diwali sale promoters')) {
  // still spread the visits over the past week, so older demo sites get realistic charts too
  const sp = await call('POST', '/admin/test-spread', { days: 7 }, admin);
  say(`Extra demo activity is already here.${sp.status === 200 ? ' Visits spread over the last 7 days for the charts.' : ''}`); process.exit(0);
}

// test tools must be on, or nothing below can move a task along
const probe = await call('POST', '/admin/tasks/00000000-0000-4000-8000-000000000000/test-views', { count: 1 }, admin);
if (probe.status === 404 && /Cannot POST|not found/i.test(JSON.stringify(probe.j)) && !/task/i.test(JSON.stringify(probe.j))) {
  console.error('The admin test tools are off. Set ENABLE_TEST_TOOLS=true in .env.prod, restart the API, then run this again.'); process.exit(3);
}

// ---- campaigns into tasks ----
async function camp(brand, o) { return must(await call('POST', '/brand/campaigns', { category: 'jobs', ...o }, people[brand].cookie), `campaign ${o.title}`).j.id; }
const tasksNow = async () => { const j = (await call('GET', '/admin/tasks?status=all', null, admin)).j; return j.rows ?? j; };
async function approve(id, rewardPaise, days) {
  must(await call('POST', `/admin/campaigns/${id}/decision`, { decision: 'approve', rewardPaise, deadlineAt: day(days) }, admin), 'approve campaign');
  return (await tasksNow()).find((t) => t.campaignId === id) ?? (await call('GET', '/admin/tasks?status=posted', null, admin)).j.find((t) => t.campaignId === id);
}
async function assign(task, who) {
  let r = await call('POST', `/admin/tasks/${task.id}/assign`, { creatorId: people[who].id }, admin);
  if (r.status === 409 || r.status === 400) r = await call('POST', `/admin/tasks/${task.id}/assign`, { creatorId: people[who].id, override: true, reason: 'Demo data' }, admin);
  must(r, `assign ${who}`); return task.id;
}
const views = (taskId, count) => call('POST', `/admin/tasks/${taskId}/test-views`, { count }, admin).then((r) => must(r, 'test views'));
const endNow = (taskId) => call('POST', `/admin/tasks/${taskId}/test-end`, {}, admin).then((r) => must(r, 'end deadline'));
async function claim(who, taskId) {
  const mine = (await call('GET', '/creator/tasks', null, people[who].cookie)).j;
  const t = (mine.tasks ?? mine).find((x) => (x.taskId ?? x.id) === taskId);
  return t ? call('POST', `/creator/tasks/${t.taskId ?? t.id}/claim`, {}, people[who].cookie) : null;
}

const plan = [
  // brand, campaign, reward, deadline days, creator, test views, then what happens
  ['greenleaf', { title: 'Diwali sale promoters', targetUrl: 'https://greenleaf.example/diwali', category: 'food', viewsTarget: 1000, budgetPaise: 60000 }, 44000, 12, 'divya', 1000, 'claim'],
  ['greenleaf', { title: 'Cloud kitchen launch, Bengaluru', targetUrl: 'https://greenleaf.example/cloud', category: 'food', viewsTarget: 800, budgetPaise: 48000 }, 34000, 10, 'kiran', 310, null],
  ['greenleaf', { title: 'Weekend chef workshop', targetUrl: 'https://greenleaf.example/chef', category: 'food', viewsTarget: 500, budgetPaise: 35000 }, 25000, 8, 'asha', 265, 'end'],
  ['greenleaf', { title: 'Night shift packers wanted', targetUrl: 'https://greenleaf.example/packers', viewsTarget: 1000, budgetPaise: 55000 }, 40000, 9, 'divya', 120, 'end-reject'],
  ['greenleaf', { title: 'Restaurant managers, Hyderabad', targetUrl: 'https://greenleaf.example/managers', viewsTarget: 600, budgetPaise: 42000 }, 30000, 7, 'ravi', 600, 'claim-approve'],
  ['northwind', { title: 'Warehouse pickers, Chennai', targetUrl: 'https://northwind.example/chennai', viewsTarget: 900, budgetPaise: 50000 }, 36000, 13, null, 0, null],
  ['northwind', { title: 'Telecalling jobs, work from home', targetUrl: 'https://northwind.example/telecalling', viewsTarget: 700, budgetPaise: 42000 }, 30000, 11, 'kiran', 0, null],
  ['brightpath', { title: 'Free demo class signups', targetUrl: 'https://brightpath.example/demo', category: 'education', viewsTarget: 500, budgetPaise: 25000 }, 18000, 6, 'ravi', 520, 'claim'],
];
const done = {};
for (const [brand, o, reward, days, who, n, then] of plan) {
  const task = await approve(await camp(brand, o), reward, days);
  if (!task) { say(`  could not find the task for ${o.title}`); continue; }
  if (!who) { say(`  ${o.title}: waiting for a creator`); continue; }
  await assign(task, who);
  if (n) await views(task.id, n);
  if (then === 'claim' || then === 'claim-approve') must(await claim(who, task.id) ?? { status: 404, j: 'task not listed' }, `claim ${o.title}`);
  if (then === 'end' || then === 'end-reject') await endNow(task.id);
  done[o.title] = { task, then, who };
  say(`  ${o.title}: ${who}, ${n} views${then ? `, ${then}` : ''}`);
}
const claims = (await call('GET', '/admin/claims', null, admin)).j; const list = claims.claims ?? claims;
const claimFor = (title) => list.find((c) => c.title === title || c.campaignTitle === title);
const ok = claimFor('Restaurant managers, Hyderabad'); if (ok) must(await call('POST', `/admin/claims/${ok.id}/decision`, { decision: 'approve' }, admin), 'approve claim');
const bad = claimFor('Night shift packers wanted');
if (bad) must(await call('POST', `/admin/claims/${bad.id}/decision`, { decision: 'reject', reason: 'Most visits came from one network within minutes. Looks like bought traffic.' }, admin), 'reject claim');
// the base seed left Ravi's bootcamp claim waiting; approve it so Ravi has money to withdraw
const boot = claimFor('Weekend coding bootcamp'); if (boot) await call('POST', `/admin/claims/${boot.id}/decision`, { decision: 'approve' }, admin);
say('tasks and claims ok');

// ---- payouts (window opened for a moment, then put back) ----
const settings = (await call('GET', '/admin/settings', null, admin)).j;
const was = (k) => (settings.find((s) => s.key === k) ?? {}).value;
const [ws, we, minWas] = [was('settlement_window_start_day') ?? 24, was('settlement_window_end_day') ?? 25, was('min_creator_redemption_paise') ?? 50000];
const setAll = (changes, reason) => call('PUT', '/admin/settings', { changes, reason }, admin);
const today = Math.min(new Date().getDate(), 27);
await setAll({ min_creator_redemption_paise: 10000, settlement_window_start_day: today, settlement_window_end_day: today + 1 }, 'Demo data');
await call('PUT', '/me/payout-details', { method: 'upi', upiId: 'raviteja@ybl' }, people.ravi.cookie);
await call('PUT', '/me/payout-details', { method: 'bank', accountName: 'Kiran Shetty', accountNumber: '50100234567812', ifsc: 'ICIC0001122', bankName: 'ICICI Bank' }, people.kiran.cookie);
await call('PUT', '/me/payout-details', { method: 'bank', accountName: 'BrightPath Academy', accountNumber: '918020045671234', ifsc: 'UTIB0000456', bankName: 'Axis Bank' }, people.brightpath.cookie);
const req = async (who, amountPaise) => (await call('POST', '/me/redemptions', { amountPaise }, people[who].cookie)).j?.id;
const r1 = await req('ravi', 30000); if (r1) await call('POST', `/admin/redemptions/${r1}/decision`, { decision: 'approve' }, admin);
const b1 = await req('brightpath', 15000);
await setAll({ settlement_window_start_day: ws, settlement_window_end_day: we, min_creator_redemption_paise: minWas }, 'Demo data finished');
say(`payouts ok (${r1 ? 'Ravi approved, ready to pay' : 'Ravi had too little to withdraw'}${b1 ? ', BrightPath refund waiting' : ''}; window put back to ${ws} and ${we})`);
// spread the visits over the last week so the creator and brand charts look like real use
const sp = await call('POST', '/admin/test-spread', { days: 7 }, admin); say(sp.status === 200 ? 'visits spread over 7 days' : 'could not spread visits');
say('\nDone. Tasks, Claims and Payouts now have something in every state.');
