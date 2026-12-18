import { Global, Module } from '@nestjs/common';
import { FakeGateway, gatewayFromEnv, type PaymentGateway } from '@rj/core';

export const GATEWAY = 'PAYMENT_GATEWAY';

/** Razorpay when keys are set. Without keys the app refuses to start in production and uses a fake gateway elsewhere. */
@Global()
@Module({
  providers: [{
    provide: GATEWAY,
    useFactory: (): PaymentGateway => {
      if (process.env.RAZORPAY_KEY_ID) return gatewayFromEnv();
      if (process.env.NODE_ENV === 'production') {
        // Staging only, and only on purpose: no real money moves and orders can be "paid" with one click.
        if (process.env.PAYMENTS_MODE !== 'fake') throw new Error('Razorpay keys are required in production');
        const secret = process.env.FAKE_GATEWAY_SECRET ?? '';
        if (secret.length < 16) throw new Error('PAYMENTS_MODE=fake needs FAKE_GATEWAY_SECRET (at least 16 characters)');
        console.warn('PAYMENTS_MODE=fake: payments are simulated. Never use this for real customers.');
        return new FakeGateway(secret);
      }
      return new FakeGateway(process.env.FAKE_GATEWAY_SECRET ?? 'dev-secret');
    },
  }],
  exports: [GATEWAY],
})
export class GatewayModule {}
