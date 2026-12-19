import { CanActivate, ExecutionContext, Inject, Injectable, SetMetadata, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Pool } from 'pg';
import { userFromToken, type Role, type SessionUser } from '@rj/core';
import { PG_POOL } from './db.module';

export const COOKIE = 'rj_session';
export const Public = () => SetMetadata('public', true);
export const Roles = (...roles: Role[]) => SetMetadata('roles', roles);

export interface AuthedRequest { cookies?: Record<string, string>; user?: SessionUser; ip?: string }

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
    return true;
  }
}
