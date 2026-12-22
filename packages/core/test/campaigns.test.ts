import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import {
  DomainError, FakeGateway, adminTasks, assignTask, brandCampaigns, brandWalletView, budgetQuote, confirmCheckout, creatorTasks, decideCampaign,
  decideUser, hashPassword, isSettlementWindow, registerBrand, registerCreator, startPlanPurchase, startTopup, submitCampaign,
  suggestAssignments, withdrawCampaign, browseCreators, creatorCard, saveCreator, setPreferredCreators, type SessionUser,
} from '../src/index.js';

let db: TestDb;
let admin: SessionUser;
const gw = new FakeGateway();
let n = 0;
const future = () => new Date(Date.now() + 14 * 86400_000);
const code = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as DomainError).code; } };
const wallet = async (id: string) => Number((await db.pool.query(`select balance_paise from accounts where owner_user_id = $1 and kind = 'brand_wallet'`, [id])).rows[0].balance_paise);

async function brandWithPlan(plan = 'Growth'): Promise<SessionUser> {
  const email = `brand${++n}@example.test`;
  const id = await registerBrand(db.pool, { email, password: 'Passw0rd12345', displayName: 'B', businessName: 'B Co' });
  await decideUser(db.pool, admin, id, 'approve');
  const b: SessionUser = { id, role: 'brand', email, displayName: 'B', status: 'approved' };
  const pid = (await db.pool.query('select id from plans where name = $1', [plan])).rows[0].id;
  const o = await startPlanPurchase(db.pool, gw, b, pid);
  await confirmCheckout(db.pool, gw, b, o.gatewayOrderId, `pay_b${n}`, gw.sign(o.gatewayOrderId, `pay_b${n}`));
  return b;
}
async function newCreator(niches: string[], reliability = 70, strength = 50): Promise<SessionUser> {
  const email = `creator${++n}@example.test`;
  const id = await registerCreator(db.pool, { email, password: 'Passw0rd12345', displayName: `Creator ${n}`, niches });
  await decideUser(db.pool, admin, id, 'approve');
  await db.pool.query('update creator_profiles set reliability_score = $2, profile_strength = $3 where user_id = $1', [id, reliability, strength]);
  return { id, role: 'creator', email, displayName: `Creator ${n}`, status: 'approved' };
}
const input = (over = {}) => ({ title: 'Hiring page', targetUrl: 'https://acme.test/jobs', category: 'jobs', viewsTarget: 3000, budgetPaise: 45000, ...over });

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.pool.query(
    `insert into users (role, email, password_hash, display_name, status) values ('admin', 'admin@example.test', $1, 'Admin', 'approved') returning id`,
    [await hashPassword('AdminPass123')]);
  admin = { id: r.rows[0].id, role: 'admin', email: 'admin@example.test', displayName: 'Admin', status: 'approved' };
}, 60_000);
afterAll(async () => { await db.drop(); });

describe('campaign submission and money', () => {
  it('quotes a minimum and a suggested budget from the views wanted', async () => {
    expect(await budgetQuote(db.pool, 3000)).toMatchObject({ minBudgetPaise: 30000, suggestedBudgetPaise: 45000 });
  });

  it('holds the budget at submission and gives it all back on rejection', async () => {
    const b = await brandWithPlan();
    const before = await wallet(b.id);
    const id = await submitCampaign(db.pool, b, input());
    expect(await wallet(b.id)).toBe(before - 45000);
    expect((await brandWalletView(db.pool, b)).heldPaise).toBe(45000);
    expect(await code(decideCampaign(db.pool, admin, id, 'reject'))).toBe('reason_required');
    await decideCampaign(db.pool, admin, id, 'reject', undefined, 'Website looks unfinished');
    expect(await wallet(b.id)).toBe(before);
    expect((await brandCampaigns(db.pool, b))[0]).toMatchObject({ status: 'rejected', rejectionReason: 'Website looks unfinished' });
    expect(await code(decideCampaign(db.pool, admin, id, 'reject', undefined, 'again'))).toBe('not_pending');
  });

  it('rejects empty offers, bad urls, and not enough wallet balance', async () => {
    const b = await brandWithPlan('Starter'); // wallet ₹999
    expect(await code(submitCampaign(db.pool, b, input({ budgetPaise: 0 })))).toBe('budget_too_low');
    expect(await code(submitCampaign(db.pool, b, input({ targetUrl: 'javascript:alert(1)' })))).toBe('bad_url');
    expect(await code(submitCampaign(db.pool, b, input({ viewsTarget: 100 })))).toBe('views_too_low');
    expect(await code(submitCampaign(db.pool, b, input({ viewsTarget: 100000, budgetPaise: 1500000 })))).toBe('insufficient_funds');
    expect(await wallet(b.id)).toBe(99900);
  });

  it('accepts an offer below the floor and leaves the decision to the admin', async () => {
    const b = await brandWithPlan('Starter');
    await submitCampaign(db.pool, b, input({ budgetPaise: 1000 }));
    expect((await brandCampaigns(db.pool, b))[0]).toMatchObject({ status: 'submitted', budgetPaise: 1000 });
  });

  it('withdrawing a pending campaign frees the money and the slot', async () => {
    const b = await brandWithPlan();
    const id = await submitCampaign(db.pool, b, input());
    await withdrawCampaign(db.pool, b, id);
    expect(await wallet(b.id)).toBe(499900);
    expect((await brandCampaigns(db.pool, b))[0].status).toBe('cancelled');
  });

  it('a plan with a cap of 5 allows exactly 5 even when submitted in parallel', async () => {
    const b = await brandWithPlan('Starter'); // 5 campaigns, ₹999
    const tp = await startTopup(db.pool, gw, b, 500000);
    await confirmCheckout(db.pool, gw, b, tp.gatewayOrderId, 'pay_cap', gw.sign(tp.gatewayOrderId, 'pay_cap'));
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => submitCampaign(db.pool, b, input({ viewsTarget: 500, budgetPaise: 5000 }))));
    expect(results.filter((r) => r.status === 'fulfilled').length).toBe(5);
    const failures = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(failures.every((f) => (f.reason as DomainError).code === 'campaign_limit')).toBe(true);
  });

  it('approval needs a sensible reward and creates the task; the slot is counted', async () => {
    const b = await brandWithPlan();
    const id = await submitCampaign(db.pool, b, input());
    expect(await code(decideCampaign(db.pool, admin, id, 'approve', { rewardPaise: 99999999, deadlineAt: future() }))).toBe('reward_above_budget');
    expect(await code(decideCampaign(db.pool, admin, id, 'approve', { rewardPaise: 30000, deadlineAt: new Date(Date.now() - 1000) }))).toBe('bad_deadline');
    await decideCampaign(db.pool, admin, id, 'approve', { rewardPaise: 30000, deadlineAt: future() });
    expect((await brandWalletView(db.pool, b)).subscription?.campaignsUsed).toBe(1);
    const t = (await adminTasks(db.pool, admin)).find((x) => x.campaignId === id)!;
    expect(t).toMatchObject({ rewardPaise: 30000, budgetPaise: 45000, marginPaise: 15000, viewsTarget: 3000 });
  });
});

describe('assignment', () => {
  it('suggests the best-fitting creator and respects capacity', async () => {
    const b = await brandWithPlan();
    const id = await submitCampaign(db.pool, b, input({ category: 'fashion' }));
    await decideCampaign(db.pool, admin, id, 'approve', { rewardPaise: 30000, deadlineAt: future() });
    const fit = await newCreator(['fashion'], 80, 70);
    await newCreator(['tech'], 95, 95);
    const s = (await suggestAssignments(db.pool, admin)).find((x) => x.campaignTitle === 'Hiring page' && x.creatorId === fit.id);
    expect(s).toBeTruthy();
    expect(s!.breakdown.categoryFit).toBe(30);
  });

  it('a task can only ever have one creator, even under a race', async () => {
    const b = await brandWithPlan();
    const id = await submitCampaign(db.pool, b, input());
    await decideCampaign(db.pool, admin, id, 'approve', { rewardPaise: 30000, deadlineAt: future() });
    const task = (await adminTasks(db.pool, admin)).find((x) => x.campaignId === id)!;
    const creators = await Promise.all(Array.from({ length: 6 }, () => newCreator(['jobs'])));
    const results = await Promise.allSettled(creators.map((c) => assignTask(db.pool, admin, task.id, c.id)));
    expect(results.filter((r) => r.status === 'fulfilled').length).toBe(1);
    const winner = (results.find((r) => r.status === 'fulfilled') as PromiseFulfilledResult<{ code: string }>).value;
    expect(winner.code).toHaveLength(8);
    const active = await db.pool.query(`select count(*)::int as n from task_assignments where task_id = $1 and status = 'active'`, [task.id]);
    expect(active.rows[0].n).toBe(1);
    expect((await brandCampaigns(db.pool, b)).find((c) => c.id === id)!.status).toBe('live');
  });

  it('creator sees the task with a share link and zero progress', async () => {
    const b = await brandWithPlan();
    const id = await submitCampaign(db.pool, b, input());
    await decideCampaign(db.pool, admin, id, 'approve', { rewardPaise: 30000, deadlineAt: future() });
    const task = (await adminTasks(db.pool, admin)).find((x) => x.campaignId === id)!;
    const c = await newCreator(['jobs']);
    const { code: linkCode } = await assignTask(db.pool, admin, task.id, c.id);
    const mine = await creatorTasks(db.pool, c, 'https://go.example.test/');
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ progressPct: 0, rewardPaise: 30000, link: `https://go.example.test/r/${linkCode}` });
  });

  it('caps active tasks per creator and blocks new assignments on the 24th and 25th (IST)', async () => {
    const b = await brandWithPlan('Business');
    const c = await newCreator(['jobs']);
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const id = await submitCampaign(db.pool, b, input({ viewsTarget: 500, budgetPaise: 5000 }));
      await decideCampaign(db.pool, admin, id, 'approve', { rewardPaise: 3000, deadlineAt: future() });
      ids.push(id);
    }
    const tasks = (await adminTasks(db.pool, admin)).filter((t) => ids.includes(t.campaignId));
    const day24 = new Date('2026-12-24T09:00:00+05:30');
    expect(isSettlementWindow(day24)).toBe(true);
    expect(isSettlementWindow(new Date('2026-12-26T00:30:00+05:30'))).toBe(false);
    expect(isSettlementWindow(new Date('2026-12-25T23:59:00+05:30'))).toBe(true);
    expect(await code(assignTask(db.pool, admin, tasks[0].id, c.id, {}, day24))).toBe('settlement_window');
    await assignTask(db.pool, admin, tasks[0].id, c.id, { override: true, reason: 'client asked' }, new Date('2026-12-18T10:00:00+05:30'));
    await assignTask(db.pool, admin, tasks[1].id, c.id);
    await assignTask(db.pool, admin, tasks[2].id, c.id);
    expect(await code(assignTask(db.pool, admin, tasks[3].id, c.id))).toBe('creator_at_capacity');
  });
});

describe('creator directory', () => {
  it('shows verified, listed creators without links; saves and filters', async () => {
    const b = await brandWithPlan();
    const c1 = await newCreator(['fashion'], 90, 80);
    await db.pool.query(`update creator_profiles set channels = $2, avg_views = 5000, languages = '{Telugu}' where user_id = $1`, [c1.id, JSON.stringify([{ platform: 'Instagram', url: 'https://instagram.com/secret', followers: 12000 }])]);
    const hidden = await newCreator(['fashion']);
    await db.pool.query('update creator_profiles set listed = false where user_id = $1', [hidden.id]);
    const pending = await registerCreator(db.pool, { email: `p${++n}@example.test`, password: 'Passw0rd12345', displayName: 'Pending', niches: ['fashion'] });
    const list = await browseCreators(db.pool, b, { niche: 'fashion' });
    const ids = list.map((c) => c.id);
    expect(ids).toContain(c1.id);
    expect(ids).not.toContain(hidden.id);
    expect(ids).not.toContain(pending);
    const card = await creatorCard(db.pool, b, c1.id);
    expect(card).toMatchObject({ followers: 12000, avgViews: 5000, languages: ['Telugu'], saved: false });
    expect(JSON.stringify(card)).not.toContain('instagram.com/secret');
    await saveCreator(db.pool, b, c1.id, true);
    expect((await browseCreators(db.pool, b, { saved: true })).map((c) => c.id)).toEqual([c1.id]);
    expect((await browseCreators(db.pool, b, { language: 'Hindi', niche: 'fashion' })).map((c) => c.id)).not.toContain(c1.id);
    expect(await code(browseCreators(db.pool, c1, {}))).toBe('forbidden');
  });

  it('a brand request makes that creator the suggested match', async () => {
    const b = await brandWithPlan();
    const strong = await newCreator(['jobs'], 100, 100);
    const asked = await newCreator(['travel'], 40, 20);
    const id = await submitCampaign(db.pool, b, input({ preferredCreatorIds: [asked.id] }));
    await decideCampaign(db.pool, admin, id, 'approve', { rewardPaise: 30000, deadlineAt: future() });
    const task = (await adminTasks(db.pool, admin, 'posted')).find((t) => t.campaignId === id)!;
    const s = (await suggestAssignments(db.pool, admin)).find((x) => x.taskId === task.id)!;
    expect(s.creatorId).toBe(asked.id);
    expect(s.breakdown.brandRequest).toBe(100);
    expect(strong.id).not.toBe(s.creatorId);
    expect(await code(setPreferredCreators(db.pool, b, id, Array(6).fill(asked.id).map((_, i) => i ? strong.id : asked.id)))).toBe(null);
    expect(await code(setPreferredCreators(db.pool, { ...b, id: strong.id }, id, []))).toBe('not_found'); // not their campaign
  });
});
