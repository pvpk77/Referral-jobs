import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import {
  DomainError, adminPlans, adminSettingsView, auditCsv, auditFeed, decideUser, hashPassword, registerCreator, setTopupPacks, updateSettings, upsertPlan, type SessionUser,
} from '../src/index.js';

let db: TestDb;
let admin: SessionUser;
const code = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as DomainError).code; } };
const sys = { payments: 'off', email: 'screen', testTools: true } as const;

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.pool.query(
    `insert into users (role, email, password_hash, display_name, status) values ('admin', 'admin@example.test', $1, 'Asha Admin', 'approved') returning id`,
    [await hashPassword('AdminPass123')]);
  admin = { id: r.rows[0].id, role: 'admin', email: 'admin@example.test', displayName: 'Asha Admin', status: 'approved' };
}, 60_000);
afterAll(async () => { await db.drop(); });

describe('settings saved together', () => {
  it('saves several values with one reason and records who changed them', async () => {
    await updateSettings(db.pool, admin, { min_creator_redemption_paise: 60000, invoice_prefix: 'cpx' }, 'New launch values');
    const v = await adminSettingsView(db.pool, admin, sys);
    const row = v.settings.find((s) => s.key === 'invoice_prefix')!;
    expect(row.value).toBe('CPX');
    expect(row.updatedBy).toBe('Asha Admin');
    expect(v.invoice.nextSeq).toBe(1);
    expect(v.topups.length).toBeGreaterThan(0);
    const audit = await auditFeed(db.pool, admin, { area: 'settings' });
    expect(audit.items.filter((i) => i.action === 'setting.update').length).toBe(2);
    expect(audit.items[0]!.reason).toBe('New launch values');
  });

  it('refuses a target price under the floor and a window that closes before it opens, saving nothing', async () => {
    expect(await code(updateSettings(db.pool, admin, { suggested_paise_per_1000_views: 5000, min_creator_redemption_paise: 70000 }, 'x'))).toBe('bad_value');
    expect(await code(updateSettings(db.pool, admin, { settlement_window_start_day: 26, settlement_window_end_day: 25 }, 'x'))).toBe('bad_value');
    const v = await adminSettingsView(db.pool, admin, sys);
    expect(v.settings.find((s) => s.key === 'min_creator_redemption_paise')!.value).toBe(60000);
    expect(await code(updateSettings(db.pool, admin, { allowed_countries: [] }, 'x'))).toBe('bad_value');
    expect(await code(updateSettings(db.pool, admin, { max_active_tasks_per_creator: 0 }, 'x'))).toBe('bad_value');
    expect(await code(updateSettings(db.pool, admin, { min_creator_redemption_paise: 1000 }, ' '))).toBe('reason_required');
  });

  it('keeps quick top-up amounts at or above the smallest top-up', async () => {
    await setTopupPacks(db.pool, admin, [100000, 50000, 300000], 'Simpler choices');
    expect((await adminSettingsView(db.pool, admin, sys)).topups).toEqual([50000, 100000, 300000]);
    expect(await code(setTopupPacks(db.pool, admin, [10000], 'x'))).toBe('bad_value');
    expect(await code(updateSettings(db.pool, admin, { min_topup_paise: 60000 }, 'x'))).toBe('bad_value');
  });
});

describe('plans for admins', () => {
  it('lists switched-off plans too, with how many brands use them', async () => {
    const id = await upsertPlan(db.pool, admin, { name: 'Trial', pricePaise: 9900, validityMonths: 1, campaignLimit: 1 });
    await upsertPlan(db.pool, admin, { id, name: 'Trial', pricePaise: 9900, validityMonths: 1, campaignLimit: 1, active: false });
    const p = (await adminPlans(db.pool, admin)).find((x) => x.id === id)!;
    expect(p.active).toBe(false);
    expect(p.activeBrands).toBe(0);
  });
});

describe('audit feed', () => {
  it('filters by area, person and text, pages older entries and exports CSV', async () => {
    const cid = await registerCreator(db.pool, { email: 'kiran@example.test', password: 'Passw0rd12345', displayName: 'Kiran Shetty' });
    await decideUser(db.pool, admin, cid, 'approve');
    const people = await auditFeed(db.pool, admin, { area: 'people' });
    expect(people.items.every((i) => i.action.startsWith('user.'))).toBe(true);
    expect(people.items.find((i) => i.action === 'user.approve')!.target).toBe('Kiran Shetty');
    expect(people.counts.settings).toBeGreaterThan(0);
    expect((await auditFeed(db.pool, admin, { q: 'kiran' })).items.length).toBeGreaterThan(0);
    expect((await auditFeed(db.pool, admin, { who: 'system' })).items.every((i) => i.actor === null)).toBe(true);
    const page = await auditFeed(db.pool, admin, { limit: 2 });
    expect(page.nextBefore).not.toBeNull();
    const older = await auditFeed(db.pool, admin, { limit: 2, before: page.nextBefore! });
    expect(older.items[0]!.id).toBeLessThan(page.items[1]!.id + 1);
    expect(page.days.reduce((a, d) => a + d.n, 0)).toBeGreaterThan(0);
    const csv = await auditCsv(db.pool, admin, { area: 'settings' });
    expect(csv.split('\n')[0]).toContain('When (IST)');
    expect(csv).toContain('changed setting');
  });
});
