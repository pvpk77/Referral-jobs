import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';
import type { Pool } from 'pg';
import { z } from 'zod';
import { setTheme, addPostLink, adminPostViews, adminSetReportedViews, creatorPostViews, decideViewReport, pendingViewReports, removePostLink, submitViewReport } from '@rj/core';
import { PG_POOL } from './db.module';
import { Roles, type AuthedRequest } from './auth.guard';

const postSchema = z.object({ url: z.string().min(4).max(500) });
const reportSchema = z.object({ views: z.number().int().min(1).max(50_000_000), proofKey: z.string().regex(/^[a-z0-9]{24}\.webp$/), note: z.string().max(500).optional() });
const decideSchema = z.object({ decision: z.enum(['approve', 'reject']), views: z.number().int().min(0).max(50_000_000).optional(), reason: z.string().max(500).optional() });
const setSchema = z.object({ views: z.number().int().min(0).max(50_000_000), note: z.string().max(500).optional() });

/** Post links and reported views: for views on Instagram, YouTube and the like, which our link cannot count. */
@Controller()
export class ViewsController {
  constructor(@Inject(PG_POOL) private pool: Pool) {}

  /** Dashboard theme: green, purple or blue. */
  @Roles('creator', 'brand', 'admin') @Put('me/theme') @HttpCode(204)
  async theme(@Req() req: AuthedRequest, @Body() body: unknown) { await setTheme(this.pool, req.user!, z.object({ theme: z.string().max(10) }).parse(body).theme); }

  @Roles('creator') @Get('creator/tasks/:id/posts')
  mine(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) { return creatorPostViews(this.pool, req.user!, id); }

  @Roles('creator') @Post('creator/tasks/:id/posts') @HttpCode(201)
  async addPost(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return { id: await addPostLink(this.pool, req.user!, id, postSchema.parse(body).url) };
  }

  @Roles('creator') @Delete('creator/tasks/:id/posts/:postId') @HttpCode(204)
  async removePost(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Param('postId', ParseUUIDPipe) postId: string) {
    await removePostLink(this.pool, req.user!, id, postId);
  }

  @Roles('creator') @Post('creator/tasks/:id/view-reports') @HttpCode(201)
  async report(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return { id: await submitViewReport(this.pool, req.user!, id, reportSchema.parse(body)) };
  }

  @Roles('admin') @Get('admin/view-reports')
  pending(@Req() req: AuthedRequest) { return pendingViewReports(this.pool, req.user!); }

  @Roles('admin') @Get('admin/tasks/:id/posts')
  adminPosts(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) { return adminPostViews(this.pool, req.user!, id); }

  @Roles('admin') @Post('admin/view-reports/:id/decision') @HttpCode(204)
  async decide(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    await decideViewReport(this.pool, req.user!, id, decideSchema.parse(body));
  }

  @Roles('admin') @Post('admin/tasks/:id/reported-views') @HttpCode(204)
  async set(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const b = setSchema.parse(body);
    await adminSetReportedViews(this.pool, req.user!, id, b.views, b.note);
  }
}
