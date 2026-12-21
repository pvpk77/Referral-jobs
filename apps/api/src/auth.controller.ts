import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply as BaseReply } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { webUrl } from './validation';
import { rate } from './ratelimit';
import { changePassword, login, logout, logoutAll, registerBrand, registerCreator, requestPasswordReset, resetPassword, sendEmailCode, userFromToken, verifyEmailCode } from '@rj/core';
import { PG_POOL } from './db.module';
import { COOKIE, Public, type AuthedRequest } from './auth.guard';

const base = { email: z.string().email(), password: z.string().min(10).max(200), displayName: z.string().min(1).max(120), phone: z.string().max(20).optional(), acceptTerms: z.literal(true) };
const creatorSchema = z.object({
  ...base,
  city: z.string().max(80).optional(),
  languages: z.array(z.string().max(40)).max(10).optional(),
  niches: z.array(z.string().max(40)).max(10).optional(),
  channels: z.array(z.object({ platform: z.string().max(40), url: webUrl(), followers: z.number().int().nonnegative().optional(), proofUrl: webUrl().optional() })).max(10).optional(),
});
const brandSchema = z.object({
  ...base,
  businessName: z.string().max(160).optional(), businessType: z.string().max(80).optional(), contactName: z.string().max(120).optional(),
  website: webUrl().optional(), gstin: z.string().max(20).optional(), address: z.string().max(400).optional(),
});
type FastifyReply = BaseReply & {
  setCookie(name: string, value: string, opts: Record<string, unknown>): FastifyReply;
  clearCookie(name: string, opts?: Record<string, unknown>): FastifyReply;
};

const MIN = 60_000;
const forgotSchema = z.object({ email: z.string().email().max(200) });
const resetSchema = z.object({ token: z.string().min(20).max(200), password: z.string().min(10).max(200) });
const changeSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(10).max(200) });
const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
const codeSchema = z.object({ email: z.string().email().max(200), code: z.string().regex(/^\s*\d{6}\s*$/) });
/** Staging only: email is not set up there, so the code is shown on screen. Never turn on for real customers. */
const showCode = () => process.env.SHOW_EMAIL_CODES === 'true';
const COOKIE_OPTS = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 14 * 24 * 3600 };

@Controller('auth')
export class AuthController {
  constructor(@Inject(PG_POOL) private pool: Pool) {}

  @Public() @Post('register/creator') @HttpCode(201)
  async regCreator(@Body() body: unknown, @Req() req: AuthedRequest) {
    rate.check(`register:${req.ip}`, 10, 60 * MIN); rate.record(`register:${req.ip}`, 60 * MIN);
    const b = creatorSchema.parse(body);
    const id = await registerCreator(this.pool, b);
    const code = await sendEmailCode(this.pool, b.email);
    return { id, status: 'pending', next: 'verify_email', ...(showCode() ? { testCode: code } : {}) };
  }

  @Public() @Post('register/brand') @HttpCode(201)
  async regBrand(@Body() body: unknown, @Req() req: AuthedRequest) {
    rate.check(`register:${req.ip}`, 10, 60 * MIN); rate.record(`register:${req.ip}`, 60 * MIN);
    const b = brandSchema.parse(body);
    const id = await registerBrand(this.pool, { ...b, businessName: b.businessName?.trim() || b.displayName });
    const code = await sendEmailCode(this.pool, b.email);
    return { id, status: 'pending', next: 'verify_email', ...(showCode() ? { testCode: code } : {}) };
  }

  /** Confirms the email with the 6-digit code and signs the person in. */
  @Public() @Post('verify-email') @HttpCode(200)
  async verifyEmail(@Body() body: unknown, @Req() req: AuthedRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const { email, code } = codeSchema.parse(body);
    rate.check(`code:ip:${req.ip}`, 30, 15 * MIN); rate.record(`code:ip:${req.ip}`, 15 * MIN);
    const { token, user } = await verifyEmailCode(this.pool, email, code);
    reply.setCookie(COOKIE, token, COOKIE_OPTS);
    return { user };
  }

  /** Sends a new code. Answers the same whether or not the email exists. */
  @Public() @Post('resend-code') @HttpCode(200)
  async resend(@Body() body: unknown, @Req() req: AuthedRequest) {
    const { email } = forgotSchema.parse(body);
    rate.check(`resend:ip:${req.ip}`, 10, 15 * MIN); rate.record(`resend:ip:${req.ip}`, 15 * MIN);
    const code = await sendEmailCode(this.pool, email);
    return { sent: true, ...(showCode() && code ? { testCode: code } : {}) };
  }

  @Public() @Post('login') @HttpCode(200)
  async doLogin(@Body() body: unknown, @Req() req: AuthedRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const { email, password } = loginSchema.parse(body);
    const ipKey = `login:ip:${req.ip}`, mailKey = `login:email:${email.trim().toLowerCase()}`;
    rate.check(ipKey, 40, 10 * MIN); rate.check(mailKey, 8, 15 * MIN);
    rate.record(ipKey, 10 * MIN);
    let session;
    try { session = await login(this.pool, email, password); } catch (e) { rate.record(mailKey, 15 * MIN); throw e; }
    rate.clear(mailKey);
    const { token, user } = session;
    reply.setCookie(COOKIE, token, COOKIE_OPTS);
    return { user };
  }

  @Post('logout') @HttpCode(204)
  async doLogout(@Req() req: AuthedRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const token = req.cookies?.[COOKIE];
    if (token) await logout(this.pool, token);
    reply.clearCookie(COOKIE, { path: '/' });
  }

  @Post('logout-all') @HttpCode(204)
  async doLogoutAll(@Req() req: AuthedRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    await logoutAll(this.pool, req.user!.id);
    reply.clearCookie(COOKIE, { path: '/' });
  }

  /** Always answers 204, whether or not the email has an account. */
  @Public() @Post('forgot') @HttpCode(204)
  async forgot(@Body() body: unknown, @Req() req: AuthedRequest) {
    const { email } = forgotSchema.parse(body);
    rate.check(`forgot:ip:${req.ip}`, 5, 15 * MIN); rate.record(`forgot:ip:${req.ip}`, 15 * MIN);
    await requestPasswordReset(this.pool, email);
  }

  @Public() @Post('reset') @HttpCode(204)
  async reset(@Body() body: unknown, @Req() req: AuthedRequest) {
    const { token, password } = resetSchema.parse(body);
    rate.check(`reset:ip:${req.ip}`, 10, 15 * MIN); rate.record(`reset:ip:${req.ip}`, 15 * MIN);
    await resetPassword(this.pool, token, password);
  }

  @Post('password') @HttpCode(204)
  async changePw(@Body() body: unknown, @Req() req: AuthedRequest) {
    const { currentPassword, newPassword } = changeSchema.parse(body);
    const key = `pw:${req.user!.id}`;
    rate.check(key, 8, 15 * MIN);
    try { await changePassword(this.pool, req.user!.id, req.cookies?.[COOKIE] ?? '', currentPassword, newPassword); } catch (e) { rate.record(key, 15 * MIN); throw e; }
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
