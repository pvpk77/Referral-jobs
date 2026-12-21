import { Body, Controller, Get, Headers, HttpCode, Inject, NotFoundException, Post, Req } from '@nestjs/common';
import type { Pool } from 'pg';
import { z } from 'zod';
import {
  FakeGateway, brandWalletView, confirmCheckout, handleWebhook, listPlans, publicConfig, startPlanPurchase, startTopup, startUpgrade, type PaymentGateway,
} from '@rj/core';
import { PG_POOL } from './db.module';
import { GATEWAY } from './gateway.module';
import { Public, Roles, type AuthedRequest } from './auth.guard';

const planSchema = z.object({ planId: z.string().uuid() });
const topupSchema = z.object({ amountPaise: z.number().int().positive() });
const confirmSchema = z.object({ orderId: z.string().min(1), paymentId: z.string().min(1), signature: z.string().min(1) });

@Controller()
export class BillingController {
  constructor(@Inject(PG_POOL) private pool: Pool, @Inject(GATEWAY) private gw: PaymentGateway) {}

  @Public() @Get('config')
  config() { return publicConfig(this.pool); }

  @Public() @Get('plans')
  plans() { return listPlans(this.pool); }

  @Roles('brand') @Get('brand/wallet')
  wallet(@Req() req: AuthedRequest) { return brandWalletView(this.pool, req.user!); }

  @Roles('brand') @Post('brand/plan/purchase') @HttpCode(200)
  purchase(@Req() req: AuthedRequest, @Body() body: unknown) {
    return startPlanPurchase(this.pool, this.gw, req.user!, planSchema.parse(body).planId);
  }

  @Roles('brand') @Post('brand/plan/upgrade') @HttpCode(200)
  upgrade(@Req() req: AuthedRequest, @Body() body: unknown) {
    return startUpgrade(this.pool, this.gw, req.user!, planSchema.parse(body).planId);
  }

  @Roles('brand') @Post('brand/topup') @HttpCode(200)
  topup(@Req() req: AuthedRequest, @Body() body: unknown) {
    return startTopup(this.pool, this.gw, req.user!, topupSchema.parse(body).amountPaise);
  }

  @Roles('brand') @Post('brand/payments/confirm') @HttpCode(200)
  confirm(@Req() req: AuthedRequest, @Body() body: unknown) {
    const b = confirmSchema.parse(body);
    return confirmCheckout(this.pool, this.gw, req.user!, b.orderId, b.paymentId, b.signature);
  }

  /** Staging and local only: pays an order with the fake gateway so the whole flow can be tried without Razorpay. */
  @Roles('brand') @Post('brand/payments/dev-confirm') @HttpCode(200)
  devConfirm(@Req() req: AuthedRequest, @Body() body: unknown) {
    if (!(this.gw instanceof FakeGateway) || (process.env.NODE_ENV === 'production' && process.env.PAYMENTS_MODE !== 'fake')) throw new NotFoundException();
    const { orderId } = z.object({ orderId: z.string().min(1) }).parse(body);
    const paymentId = `pay_dev_${orderId}`;
    return confirmCheckout(this.pool, this.gw, req.user!, orderId, paymentId, this.gw.sign(orderId, paymentId));
  }

  @Public() @Post('webhooks/razorpay') @HttpCode(200)
  webhook(@Req() req: { rawBody?: Buffer }, @Headers('x-razorpay-signature') sig: string) {
    return handleWebhook(this.pool, this.gw, req.rawBody?.toString('utf8') ?? '', sig ?? '');
  }
}
