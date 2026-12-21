import { CanActivate, ExecutionContext, Inject, Injectable, SetMetadata, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Pool } from 'pg';
import { userFromToken, type Role, type SessionUser } from '@rj/core';
import { PG_POOL } from './db.module';

export const COOKIE = 'rj_session';
export const Public = () => SetMetadata('public', true);
export const Roles = (...roles: Role[]) => SetMetadata('roles', roles);

export interface AuthedRequest { cookies?: Record<string, string>; user?: SessionUser; ip?: string; method?: string; url?: string }

/** What an unverified person may still change: their own profile and verification, pictures, support, and sign-out.
 *  Anything that moves money or work (tasks, campaigns, payments, payouts) waits for approval. */
const OPEN_WHILE_UNVERIFIED = [
  /^\/auth\//, /^\/me\/profile$/, /^\/me\/verification$/, /^\/me\/uploads$/, /^\/me\/notifications\/read$/,
  /^\/me\/payout-details$/, /^\/creator\/pan$/, /^\/brand\/saved-creators\/[^/]+$/, /^\/support\/tickets(\/[^/]+\/(reply|close))?$/,
];

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(PG_POOL) private pool: Pool, @Inject(Reflector) private reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>('public', targets)) return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const user = await userFromToken(this.pool, req.cookies?.[COOKIE]);
    if (!user) throw new UnauthorizedException();
    req.user = user;
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>('roles', targets);
    if (roles && !roles.includes(user.role)) throw new ForbiddenException();
    if (user.status !== 'approved' && user.role !== 'admin' && req.method !== 'GET' && req.method !== 'HEAD') {
      const path = (req.url ?? '').split('?')[0]!;
      if (!OPEN_WHILE_UNVERIFIED.some((r) => r.test(path))) {
        throw new ForbiddenException({ error: 'not_verified', message: user.submittedAt
          ? 'Your account is being verified. You can do this once our team approves it, usually within a day.'
          : 'Verify your account first. Fill in your details and send them to our team.' });
      }
    }
    return true;
  }
}
