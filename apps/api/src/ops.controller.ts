import { Body, Controller, Get, Header, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import type { Pool } from 'pg';
import { z } from 'zod';
import { webUrl } from './validation';
import {
  adminInvoicesCsv, brandInvoices, getInvoice, getMyProfile, updateMyProfile, adminOverview, adminDashboard, creatorTaskDetail, creatorStatement, creatorTasks, listInbox, markInboxRead, redemptionMinimum, simulateViews, endTaskNow, adminRedemptions, adminReport, closeTicket, createTicket, creatorEarnings, decideClaim, decideRedemption, forbidden,
  adminUserDetail, getTicket, leaderboard, listAudit, listSettings, listTickets, listUsers, markRedemptionFailed, markRedemptionPaid, myPayoutDetails, myRedemptions,
  payoutBatchCsv, pendingClaims, redemptionWindowOpen, replyTicket, requestClaim, requestRedemption, runDailyJobs, setLeaderboardOptOut, setPan,
  setPayoutDetails, setProfileStrength, setUserSuspended, taskStats, updateSetting, upsertPlan,
  creatorDashboard, brandDashboard, spreadHistory, adminSettingsView, updateSettings, adminPlans, setTopupPacks, auditFeed, auditCsv, AUDIT_AREAS, type AuditQuery,
} from '@rj/core';
import { PG_POOL } from './db.module';
import { Roles, type AuthedRequest } from './auth.guard';

const payoutSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('upi'), upiId: z.string().max(100) }),
  z.object({ method: z.literal('bank'), accountName: z.string().max(120), accountNumber: z.string().max(30), ifsc: z.string().max(15), bankName: z.string().max(80).optional() }),
]);
const profileSchema = z.object({
  displayName: z.string().min(1).max(120).optional(), phone: z.string().max(25).nullable().optional(), emailNotifications: z.boolean().optional(),
  city: z.string().max(80).nullable().optional(), languages: z.array(z.string().max(40)).max(10).optional(), avgViews: z.number().int().min(0).max(1_000_000_000).nullable().optional(), listed: z.boolean().optional(), niches: z.array(z.string().max(40)).max(10).optional(),
  channels: z.array(z.object({ platform: z.string().min(1).max(40), url: webUrl(300), followers: z.number().int().min(0).max(1_000_000_000).optional() })).max(8).optional(),
  audienceNotes: z.string().max(1000).nullable().optional(),
  businessName: z.string().min(1).max(160).optional(), businessType: z.string().max(80).nullable().optional(), contactName: z.string().max(120).nullable().optional(),
  website: webUrl(300).nullable().optional(), gstin: z.string().max(20).nullable().optional(), address: z.string().max(400).nullable().optional(),
}).strict();
const reasonSchema = z.object({ reason: z.string().max(500).optional() });
const auditQuery = (q: Record<string, string>): AuditQuery => ({
  area: q.area && q.area in AUDIT_AREAS ? (q.area as AuditQuery['area']) : undefined,
  who: ['admin', 'creator', 'brand', 'system'].includes(q.who ?? '') ? (q.who as AuditQuery['who']) : undefined,
  from: q.from, to: q.to, q: q.q?.slice(0, 100), before: q.before && /^\d+$/.test(q.before) ? Number(q.before) : undefined,
});
const testToolsOn = () => process.env.ENABLE_TEST_TOOLS === 'true';
const claimDecision = z.object({ decision: z.enum(['approve', 'reject']), reason: z.string().max(500).optional(), invalidTraffic: z.boolean().optional() });
const redemptionDecision = z.object({ decision: z.enum(['approve', 'reject']), reason: z.string().max(500).optional() });
const ticketSchema = z.object({ subject: z.string().min(1).max(160), body: z.string().min(1).max(4000) });
const bodySchema = z.object({ body: z.string().min(1).max(4000) });

@Controller()
export class OpsController {
  constructor(@Inject(PG_POOL) private pool: Pool) {}

  // ---------- creator ----------
  @Roles('creator') @Get('creator/earnings')
  earnings(@Req() req: AuthedRequest) { return creatorEarnings(this.pool, req.user!); }

  @Roles('creator') @Get('creator/tasks/:id')
  taskDetail(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) { return creatorTaskDetail(this.pool, req.user!, id, process.env.TRACKER_PUBLIC_URL ?? 'http://localhost:4100'); }

  @Roles('creator') @Get('creator/dashboard')
  creatorDash(@Req() req: AuthedRequest) { return creatorDashboard(this.pool, req.user!, process.env.TRACKER_PUBLIC_URL ?? 'http://localhost:4100'); }

  @Roles('brand') @Get('brand/dashboard')
  brandDash(@Req() req: AuthedRequest) { return brandDashboard(this.pool, req.user!); }

  @Roles('creator') @Get('creator/statement')
  statement(@Req() req: AuthedRequest) { return creatorStatement(this.pool, req.user!); }

  @Roles('creator', 'brand') @Get('me/notifications')
  inbox(@Req() req: AuthedRequest) { return listInbox(this.pool, req.user!); }

  @Roles('creator', 'brand') @Post('me/notifications/read') @HttpCode(204)
  async inboxRead(@Req() req: AuthedRequest) { await markInboxRead(this.pool, req.user!); }

  @Roles('creator') @Post('creator/tasks/:id/claim') @HttpCode(201)
  async claim(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) { return { id: await requestClaim(this.pool, req.user!, id) }; }

  @Roles('creator') @Get('creator/tasks/:id/stats')
  async creatorStats(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) {
    const own = await this.pool.query(`select 1 from task_assignments where task_id = $1 and creator_id = $2`, [id, req.user!.id]);
    if (!own.rowCount) throw forbidden();
    return taskStats(this.pool, id);
  }

  @Roles('creator') @Get('creator/leaderboard')
  board(@Req() req: AuthedRequest) { return leaderboard(this.pool, req.user!); }

  @Roles('creator') @Put('creator/leaderboard-opt-out') @HttpCode(204)
  async optOut(@Req() req: AuthedRequest, @Body() body: unknown) { await setLeaderboardOptOut(this.pool, req.user!, z.object({ optOut: z.boolean() }).parse(body).optOut); }

  @Roles('creator') @Put('creator/pan') @HttpCode(204)
  async pan(@Req() req: AuthedRequest, @Body() body: unknown) { await setPan(this.pool, req.user!, z.object({ pan: z.string().max(12) }).parse(body).pan); }

  // ---------- creator and brand ----------
  @Roles('creator', 'brand') @Get('me/profile')
  profile(@Req() req: AuthedRequest) { return getMyProfile(this.pool, req.user!); }

  @Roles('creator', 'brand') @Put('me/profile') @HttpCode(204)
  async setProfile(@Req() req: AuthedRequest, @Body() body: unknown) { await updateMyProfile(this.pool, req.user!, profileSchema.parse(body)); }

  /** Everything we hold about this person that they can see, as one download. */
  @Roles('creator') @Get('me/export') @Header('content-disposition', 'attachment; filename="my-creatorpayin-data.json"')
  async exportMine(@Req() req: AuthedRequest) {
    const base = process.env.TRACKER_PUBLIC_URL ?? 'http://localhost:4100';
    return { exportedAt: new Date().toISOString(), profile: await getMyProfile(this.pool, req.user!), tasks: await creatorTasks(this.pool, req.user!, base), statement: await creatorStatement(this.pool, req.user!), payouts: await myRedemptions(this.pool, req.user!) };
  }

  @Roles('brand') @Get('brand/invoices')
  invoices(@Req() req: AuthedRequest) { return brandInvoices(this.pool, req.user!); }

  @Roles('brand', 'admin') @Get('invoices/:id')
  invoice(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) { return getInvoice(this.pool, req.user!, id); }

  @Roles('admin') @Get('admin/invoices.csv') @Header('content-type', 'text/csv; charset=utf-8') @Header('content-disposition', 'attachment; filename="invoices.csv"')
  adminInvoices(@Req() req: AuthedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    const ok = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
    return adminInvoicesCsv(this.pool, req.user!, ok(from) ?? '2000-01-01', ok(to) ?? '2100-01-01');
  }

  @Roles('creator', 'brand') @Get('me/payout-details')
  payout(@Req() req: AuthedRequest) { return myPayoutDetails(this.pool, req.user!); }

  @Roles('creator', 'brand') @Put('me/payout-details') @HttpCode(204)
  async setPayout(@Req() req: AuthedRequest, @Body() body: unknown) { await setPayoutDetails(this.pool, req.user!, payoutSchema.parse(body)); }

  @Roles('creator', 'brand') @Get('me/redemptions')
  async redemptions(@Req() req: AuthedRequest) {
    return { windowOpen: await redemptionWindowOpen(this.pool), minPaise: await redemptionMinimum(this.pool, req.user!), requests: await myRedemptions(this.pool, req.user!) };
  }

  @Roles('creator', 'brand') @Post('me/redemptions') @HttpCode(201)
  async redeem(@Req() req: AuthedRequest, @Body() body: unknown) {
    return { id: await requestRedemption(this.pool, req.user!, z.object({ amountPaise: z.number().int().positive() }).parse(body).amountPaise) };
  }

  @Roles('brand') @Get('brand/campaigns/:id/stats')
  async brandStats(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) {
    if (req.user!.role !== 'brand') throw forbidden();
    const t = await this.pool.query(`select t.id from tasks t join campaigns c on c.id = t.campaign_id where c.id = $1 and c.brand_id = $2`, [id, req.user!.id]);
    if (!t.rowCount) return { clicks: 0, totalViews: 0, eligibleViews: 0, byDay: [], byHour: [], reasons: {}, lastViewAt: null, today: 0 };
    return taskStats(this.pool, t.rows[0].id);
  }

  // ---------- support: everyone ----------
  @Roles('creator', 'brand', 'admin') @Get('support/tickets')
  tickets(@Req() req: AuthedRequest, @Query('status') status?: string) { return listTickets(this.pool, req.user!, status); }

  @Roles('creator', 'brand') @Post('support/tickets') @HttpCode(201)
  async newTicket(@Req() req: AuthedRequest, @Body() body: unknown) {
    const b = ticketSchema.parse(body);
    return { id: await createTicket(this.pool, req.user!, b.subject, b.body) };
  }

  @Roles('creator', 'brand', 'admin') @Get('support/tickets/:id')
  ticket(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) { return getTicket(this.pool, req.user!, id); }

  @Roles('creator', 'brand', 'admin') @Post('support/tickets/:id/reply') @HttpCode(204)
  async reply(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { await replyTicket(this.pool, req.user!, id, bodySchema.parse(body).body); }

  @Roles('creator', 'brand', 'admin') @Post('support/tickets/:id/close') @HttpCode(204)
  async close(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) { await closeTicket(this.pool, req.user!, id); }

  // ---------- admin ----------
  @Roles('admin') @Get('admin/overview')
  async overview(@Req() req: AuthedRequest) { return { ...(await adminOverview(this.pool, req.user!)), testTools: testToolsOn() }; }

  @Roles('admin') @Post('admin/tasks/:id/test-views') @HttpCode(200)
  testViews(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    if (!testToolsOn()) throw new NotFoundException();
    return simulateViews(this.pool, req.user!, id, z.object({ count: z.number().int().min(1).max(1_000_000) }).parse(body).count);
  }

  @Roles('admin') @Post('admin/test-spread') @HttpCode(200)
  testSpread(@Req() req: AuthedRequest, @Body() body: unknown) {
    if (!testToolsOn()) throw new NotFoundException();
    return spreadHistory(this.pool, req.user!, z.object({ days: z.number().int().min(1).max(14) }).parse(body).days);
  }

  @Roles('admin') @Post('admin/tasks/:id/test-end') @HttpCode(200)
  async testEnd(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) {
    if (!testToolsOn()) throw new NotFoundException();
    await endTaskNow(this.pool, req.user!, id); return { ok: true };
  }

  @Roles('admin') @Get('admin/dashboard')
  dashboard(@Req() req: AuthedRequest, @Query('period') period?: string) {
    return adminDashboard(this.pool, req.user!, period === 'day' || period === 'month' ? period : 'week');
  }

  @Roles('admin') @Get('admin/reports/:period')
  report(@Req() req: AuthedRequest, @Param('period') period: string) {
    return adminReport(this.pool, req.user!, z.enum(['daily', 'weekly', 'monthly']).parse(period));
  }

  @Roles('admin') @Get('admin/claims')
  claims(@Req() req: AuthedRequest) { return pendingClaims(this.pool, req.user!); }

  @Roles('admin') @Get('admin/tasks/:id/stats')
  adminStats(@Param('id', ParseUUIDPipe) id: string) { return taskStats(this.pool, id); }

  @Roles('admin') @Post('admin/claims/:id/decision') @HttpCode(200)
  async decideClaim(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = claimDecision.parse(body);
    return { result: await decideClaim(this.pool, req.user!, id, b.decision, b.reason, b.invalidTraffic) };
  }

  @Roles('admin') @Get('admin/redemptions')
  adminRedemptions(@Req() req: AuthedRequest, @Query('status') status?: string) { return adminRedemptions(this.pool, req.user!, status); }

  @Roles('admin') @Post('admin/redemptions/:id/decision') @HttpCode(204)
  async decideRedemption(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = redemptionDecision.parse(body);
    await decideRedemption(this.pool, req.user!, id, b.decision, b.reason);
  }

  @Roles('admin') @Post('admin/redemptions/:id/paid') @HttpCode(204)
  async paid(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await markRedemptionPaid(this.pool, req.user!, id, z.object({ reference: z.string().min(1).max(100) }).parse(body).reference);
  }

  @Roles('admin') @Post('admin/redemptions/:id/failed') @HttpCode(204)
  async failed(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await markRedemptionFailed(this.pool, req.user!, id, z.object({ reason: z.string().min(1).max(500) }).parse(body).reason);
  }

  @Roles('admin') @Get('admin/payouts/batch.csv') @Header('content-type', 'text/csv; charset=utf-8') @Header('content-disposition', 'attachment; filename="payouts.csv"')
  batch(@Req() req: AuthedRequest) { return payoutBatchCsv(this.pool, req.user!); }

  @Roles('admin') @Get('admin/users')
  users(@Req() req: AuthedRequest, @Query('role') role?: string, @Query('status') status?: string) {
    return listUsers(this.pool, req.user!, role === 'creator' || role === 'brand' ? role : undefined, status);
  }

  @Roles('admin') @Get('admin/users/:id')
  userDetail(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) { return adminUserDetail(this.pool, req.user!, id); }

  @Roles('admin') @Post('admin/users/:id/suspend') @HttpCode(204)
  async suspend(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await setUserSuspended(this.pool, req.user!, id, true, z.object({ reason: z.string().min(1).max(500) }).parse(body).reason);
  }

  @Roles('admin') @Post('admin/users/:id/restore') @HttpCode(204)
  async restore(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await setUserSuspended(this.pool, req.user!, id, false, z.object({ reason: z.string().min(1).max(500) }).parse(body).reason);
  }

  @Roles('admin') @Put('admin/creators/:id/profile-strength') @HttpCode(204)
  async strength(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = z.object({ strength: z.number().int().min(0).max(100), note: z.string().max(300).optional() }).parse(body);
    await setProfileStrength(this.pool, req.user!, id, b.strength, b.note);
  }

  @Roles('admin') @Get('admin/settings')
  settings(@Req() req: AuthedRequest) { return listSettings(this.pool, req.user!); }

  @Roles('admin') @Put('admin/settings/:key') @HttpCode(204)
  async setSetting(@Req() req: AuthedRequest, @Param('key') key: string, @Body() body: unknown) {
    const b = z.object({ value: z.union([z.number(), z.string().min(1).max(500), z.array(z.string())]), reason: z.string().min(1).max(300) }).parse(body);
    await updateSetting(this.pool, req.user!, key, b.value, b.reason);
  }

  @Roles('admin') @Post('admin/plans') @HttpCode(200)
  async plan(@Req() req: AuthedRequest, @Body() body: unknown) {
    const b = z.object({ id: z.string().uuid().optional(), name: z.string().min(1).max(60), pricePaise: z.number().int().positive(), validityMonths: z.number().int().positive(), campaignLimit: z.number().int().positive().nullable(), active: z.boolean().optional() }).parse(body);
    return { id: await upsertPlan(this.pool, req.user!, b) };
  }

  @Roles('admin') @Get('admin/settings/view')
  settingsView(@Req() req: AuthedRequest) {
    const key = process.env.RAZORPAY_KEY_ID ?? '';
    return adminSettingsView(this.pool, req.user!, {
      payments: !key ? 'off' : key.startsWith('rzp_test') ? 'test' : 'live',
      email: process.env.SMTP_URL ? 'on' : process.env.SHOW_EMAIL_CODES === 'true' ? 'screen' : 'off',
      testTools: testToolsOn(),
    });
  }

  @Roles('admin') @Put('admin/settings') @HttpCode(204)
  async setSettings(@Req() req: AuthedRequest, @Body() body: unknown) {
    const b = z.object({ changes: z.record(z.string().max(60), z.union([z.number(), z.string().max(500), z.array(z.string().max(10)).max(50)])), reason: z.string().min(1).max(300) }).parse(body);
    await updateSettings(this.pool, req.user!, b.changes, b.reason);
  }

  @Roles('admin') @Get('admin/plans')
  plans(@Req() req: AuthedRequest) { return adminPlans(this.pool, req.user!); }

  @Roles('admin') @Put('admin/topup-amounts') @HttpCode(204)
  async topups(@Req() req: AuthedRequest, @Body() body: unknown) {
    const b = z.object({ amountsPaise: z.array(z.number().int().positive()).min(1).max(6), reason: z.string().min(1).max(300) }).parse(body);
    await setTopupPacks(this.pool, req.user!, b.amountsPaise, b.reason);
  }

  @Roles('admin') @Get('admin/audit/feed')
  feed(@Req() req: AuthedRequest, @Query() q: Record<string, string>) { return auditFeed(this.pool, req.user!, auditQuery(q)); }

  @Roles('admin') @Get('admin/audit.csv') @Header('content-type', 'text/csv; charset=utf-8') @Header('content-disposition', 'attachment; filename="audit-log.csv"')
  auditExport(@Req() req: AuthedRequest, @Query() q: Record<string, string>) { return auditCsv(this.pool, req.user!, auditQuery(q)); }

  @Roles('admin') @Get('admin/audit')
  audit(@Req() req: AuthedRequest, @Query('entity') entity?: string) { return listAudit(this.pool, req.user!, { entity }); }

  @Roles('admin') @Post('admin/jobs/run') @HttpCode(200)
  runJobs() { return runDailyJobs(this.pool); }
}
