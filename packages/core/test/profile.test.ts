import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@rj/db/testing';
import { decideUser, getMyProfile, hashPassword, registerBrand, registerCreator, updateMyProfile, updateSetting, type SessionUser } from '../src/index.js';

let db: TestDb; let admin: SessionUser; let creator: SessionUser; let brand: SessionUser;
beforeAll(async () => {
  db = await createTestDb();
  const r = await db.pool.query(`insert into users (role,email,password_hash,display_name,status) values ('admin','a@x.test',$1,'Admin','approved') returning id`, [await hashPassword('AdminPass123')]);
  admin = { id: r.rows[0].id, role: 'admin', email: 'a@x.test', displayName: 'Admin', status: 'approved' };
  const cid = await registerCreator(db.pool, { email: 'c@x.test', password: 'Passw0rd12345', displayName: 'Asha Kumar', city: 'Pune', niches: ['tech'] });
  const bid = await registerBrand(db.pool, { email: 'b@x.test', password: 'Passw0rd12345', displayName: 'Meera', businessName: 'Northwind' });
  await decideUser(db.pool, admin, cid, 'approve'); await decideUser(db.pool, admin, bid, 'approve');
  creator = { id: cid, role: 'creator', email: 'c@x.test', displayName: 'Asha Kumar', status: 'approved' };
  brand = { id: bid, role: 'brand', email: 'b@x.test', displayName: 'Meera', status: 'approved' };
}, 60_000);
afterAll(async () => { await db.drop(); });

describe('profiles', () => {
  it('changes only the fields sent and records what changed', async () => {
    await updateMyProfile(db.pool, creator, { city: 'Mumbai', channels: [{ platform: 'YouTube', url: 'https://youtube.com/@a', followers: 9000 }] });
    const p = await getMyProfile(db.pool, creator) as { city: string; niches: string[]; channels: unknown[] };
    expect(p.city).toBe('Mumbai'); expect(p.niches).toEqual(['tech']); expect(p.channels).toHaveLength(1);
    const a = (await db.pool.query(`select before, after from audit_log where action = 'profile.update' and entity_id = $1 order by id desc limit 1`, [creator.id])).rows[0];
    expect(Object.keys(a.after).sort()).toEqual(['channels', 'city']);
  });
  it('validates GSTIN and phone, and normalises GSTIN to capitals', async () => {
    await expect(updateMyProfile(db.pool, brand, { gstin: '12345' })).rejects.toMatchObject({ code: 'bad_gstin' });
    await expect(updateMyProfile(db.pool, brand, { phone: 'abc' })).rejects.toMatchObject({ code: 'bad_phone' });
    await updateMyProfile(db.pool, brand, { gstin: '29abcde1234f1z5', phone: '+91 98765 43210' });
    expect((await getMyProfile(db.pool, brand) as { gstin: string }).gstin).toBe('29ABCDE1234F1Z5');
  });
  it('keeps a creator from editing as a brand and an admin from having a profile', async () => {
    await expect(getMyProfile(db.pool, admin)).rejects.toMatchObject({ code: 'forbidden' });
    await updateMyProfile(db.pool, creator, { businessName: 'Sneaky' } as never);
    expect(await getMyProfile(db.pool, creator)).not.toHaveProperty('businessName');
  });
});

describe('invoice settings', () => {
  it('accepts valid platform details and refuses bad ones', async () => {
    await updateSetting(db.pool, admin, 'platform_gstin', '29aaaaa0000a1z5', 'real details');
    expect((await db.pool.query(`select value from settings where key = 'platform_gstin'`)).rows[0].value).toBe('29AAAAA0000A1Z5');
    await expect(updateSetting(db.pool, admin, 'platform_gstin', 'nope', 'x')).rejects.toMatchObject({ code: 'bad_value' });
    await expect(updateSetting(db.pool, admin, 'platform_state_code', '9', 'x')).rejects.toMatchObject({ code: 'bad_value' });
    await expect(updateSetting(db.pool, admin, 'invoice_prefix', 'bad prefix!', 'x')).rejects.toMatchObject({ code: 'bad_value' });
    await expect(updateSetting(db.pool, admin, 'gst_rate_pct', 40, 'x')).rejects.toMatchObject({ code: 'bad_value' });
    await updateSetting(db.pool, admin, 'gst_rate_pct', 18, 'confirmed with accountant');
  });
});
