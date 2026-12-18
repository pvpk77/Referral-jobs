import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import type { Pool } from 'pg';
import { z } from 'zod';
import { decideUser, listPendingUsers } from '@rj/core';
import { PG_POOL } from './db.module';
import { Roles, type AuthedRequest } from './auth.guard';

const decisionSchema = z.object({ decision: z.enum(['approve', 'reject']), reason: z.string().max(500).optional() });

@Controller('admin')
@Roles('admin')
export class AdminController {
  constructor(@Inject(PG_POOL) private pool: Pool) {}

  @Get('users/pending')
  pending(@Req() req: AuthedRequest) {
    return listPendingUsers(this.pool, req.user!);
  }

  @Post('users/:id/decision') @HttpCode(204)
  async decide(@Req() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { decision, reason } = decisionSchema.parse(body);
    await decideUser(this.pool, req.user!, id, decision, reason);
  }
}
