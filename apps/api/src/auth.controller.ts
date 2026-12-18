import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply as BaseReply } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { login, logout, registerBrand, registerCreator, userFromToken } from '@rj/core';
import { PG_POOL } from './db.module';
import { COOKIE, Public, type AuthedRequest } from './auth.guard';

const base = { email: z.string().email(), password: z.string().min(10).max(200), displayName: z.string().min(1).max(120), phone: z.string().max(20).optional() };
const creatorSchema = z.object({
  ...base,
  city: z.string().max(80).optional(),
  languages: z.array(z.string().max(40)).max(10).optional(),
  niches: z.array(z.string().max(40)).max(10).optional(),
  channels: z.array(z.object({ platform: z.string().max(40), url: z.string().url(), followers: z.number().int().nonnegative().optional(), proofUrl: z.string().url().optional() })).max(10).optional(),
});
const brandSchema = z.object({
  ...base,
  businessName: z.string().min(1).max(160), businessType: z.string().max(80).optional(), contactName: z.string().max(120).optional(),
  website: z.string().url().optional(), gstin: z.string().max(20).optional(), address: z.string().max(400).optional(),
});
type FastifyReply = BaseReply & {
  setCookie(name: string, value: string, opts: Record<string, unknown>): FastifyReply;
  clearCookie(name: string, opts?: Record<string, unknown>): FastifyReply;
};

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

@Controller('auth')
export class AuthController {
  constructor(@Inject(PG_POOL) private pool: Pool) {}

  @Public() @Post('register/creator') @HttpCode(201)
  async regCreator(@Body() body: unknown) {
    const id = await registerCreator(this.pool, creatorSchema.parse(body));
    return { id, status: 'pending' };
  }

  @Public() @Post('register/brand') @HttpCode(201)
  async regBrand(@Body() body: unknown) {
    const id = await registerBrand(this.pool, brandSchema.parse(body));
    return { id, status: 'pending' };
  }

  @Public() @Post('login') @HttpCode(200)
  async doLogin(@Body() body: unknown, @Res({ passthrough: true }) reply: FastifyReply) {
    const { email, password } = loginSchema.parse(body);
    const { token, user } = await login(this.pool, email, password);
    reply.setCookie(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 14 * 24 * 3600 });
    return { user };
  }

  @Post('logout') @HttpCode(204)
  async doLogout(@Req() req: AuthedRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const token = req.cookies?.[COOKIE];
    if (token) await logout(this.pool, token);
    reply.clearCookie(COOKIE, { path: '/' });
  }

  /** Quiet check for public pages: answers 200 with a null user instead of 401, so signed-out visitors see no console errors. */
  @Public() @Get('session')
  async session(@Req() req: AuthedRequest) {
    return { user: (await userFromToken(this.pool, req.cookies?.[COOKIE])) ?? null };
  }

  @Get('me')
  me(@Req() req: AuthedRequest) {
    return { user: req.user };
  }
}
