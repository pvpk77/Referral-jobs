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
      if (process.env.NODE_ENV === 'production') throw new Error('Razorpay keys are required in production');
      return new FakeGateway(process.env.FAKE_GATEWAY_SECRET ?? 'dev-secret');
    },
  }],
  exports: [GATEWAY],
})
export class GatewayModule {}
