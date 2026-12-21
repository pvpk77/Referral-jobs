import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import type { Pool } from 'pg';
import { z } from 'zod';
import { webUrl } from './validation';
import {
  adminCampaigns, adminCampaignList, adminTasks, assignTask, brandCampaigns, offerCheck, creatorTasks, decideCampaign, submitCampaign, suggestAssignments, withdrawCampaign,
} from '@rj/core';
import { PG_POOL } from './db.module';
import { Roles, type AuthedRequest } from './auth.guard';

const campaignSchema = z.object({
  title: z.string().min(1).max(160), targetUrl: webUrl(), category: z.string().max(60).optional(), description: z.string().max(2000).optional(),
  viewsTarget: z.number().int().positive(), budgetPaise: z.number().int().positive(), imageKey: z.string().regex(/^[a-z0-9]{24}\.webp$/).nullable().optional(),
});
const approveSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  rewardPaise: z.number().int().nonnegative().optional(), deadlineAt: z.coerce.date().optional(),
  minDeliveryPct: z.number().int().min(0).max(100).optional(), reason: z.string().max(500).optional(),
});
const assignSchema = z.object({ creatorId: z.string().uuid(), override: z.boolean().optional(), reason: z.string().max(500).optional() });
const baseUrl = () => process.env.TRACKER_PUBLIC_URL ?? 'http://localhost:4100';

@Controller()
export class CampaignsController {
  constructor(@Inject(PG_POOL) private pool: Pool) {}

  // ----- brand -----
  @Roles('brand') @Get('brand/offer-check')
  offer(@Query('views') views: string, @Query('budget') budget: string) { return offerCheck(this.pool, Number(views) || 0, Number(budget) || 0); }

  @Roles('brand') @Get('brand/campaigns')
  mine(@Req() req: AuthedRequest) { return brandCampaigns(this.pool, req.user!); }

  @Roles('brand') @Post('brand/campaigns') @HttpCode(201)
  async create(@Req() req: AuthedRequest, @Body() body: unknown) {
    return { id: await submitCampaign(this.pool, req.user!, campaignSchema.parse(body)) };
  }

  @Roles('brand') @Post('brand/campaigns/:id/withdraw') @HttpCode(204)
  async withdraw(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) {
    await withdrawCampaign(this.pool, req.user!, id);
  }

  // ----- admin -----
  @Roles('admin') @Get('admin/campaigns/list')
  adminAll(@Req() req: AuthedRequest, @Query('filter') filter = 'running') { return adminCampaignList(this.pool, req.user!, filter); }

  @Roles('admin') @Get('admin/campaigns')
  adminList(@Req() req: AuthedRequest, @Query('status') status?: string) { return adminCampaigns(this.pool, req.user!, status); }

  @Roles('admin') @Post('admin/campaigns/:id/decision') @HttpCode(204)
  async decide(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = approveSchema.parse(body);
    const opts = b.decision === 'approve' && b.rewardPaise !== undefined && b.deadlineAt
      ? { rewardPaise: b.rewardPaise, deadlineAt: b.deadlineAt, minDeliveryPct: b.minDeliveryPct } : undefined;
    await decideCampaign(this.pool, req.user!, id, b.decision, opts, b.reason);
  }

  @Roles('admin') @Get('admin/tasks')
  tasks(@Req() req: AuthedRequest, @Query('status') status?: string) { return adminTasks(this.pool, req.user!, status); }

  @Roles('admin') @Get('admin/tasks/suggestions')
  suggestions(@Req() req: AuthedRequest) { return suggestAssignments(this.pool, req.user!); }

  @Roles('admin') @Post('admin/tasks/:id/assign') @HttpCode(200)
  assign(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = assignSchema.parse(body);
    return assignTask(this.pool, req.user!, id, b.creatorId, { override: b.override, reason: b.reason });
  }

  // ----- creator -----
  @Roles('creator') @Get('creator/tasks')
  creatorList(@Req() req: AuthedRequest) { return creatorTasks(this.pool, req.user!, baseUrl()); }
}
