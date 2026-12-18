import { Controller, Get, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AdminController } from './admin.controller';
import { AuthController } from './auth.controller';
import { AuthGuard, Public } from './auth.guard';
import { DbModule } from './db.module';
import { DomainErrorFilter } from './domain-error.filter';

@Controller()
class HealthController {
  @Public() @Get('health')
  health() { return { ok: true, app: 'api' }; }
}

@Module({
  imports: [DbModule],
  controllers: [HealthController, AuthController, AdminController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: DomainErrorFilter },
  ],
})
export class AppModule {}
