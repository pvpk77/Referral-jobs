import { Controller, Get, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AdminController } from './admin.controller';
import { AuthController } from './auth.controller';
import { AuthGuard, Public } from './auth.guard';
import { DbModule } from './db.module';
import { GatewayModule } from './gateway.module';
import { BillingController } from './billing.controller';
import { CampaignsController } from './campaigns.controller';
import { OpsController } from './ops.controller';
import { MediaController } from './media.controller';
import { ViewsController } from './views.controller';
import { Scheduler } from './scheduler';
import { DomainErrorFilter } from './domain-error.filter';

@Controller()
class HealthController {
  @Public() @Get('health')
  health() { return { ok: true, app: 'api' }; }
}

@Module({
  imports: [DbModule, GatewayModule],
  controllers: [HealthController, AuthController, AdminController, BillingController, CampaignsController, OpsController, MediaController, ViewsController],
  providers: [
    Scheduler,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: DomainErrorFilter },
  ],
})
export class AppModule {}
