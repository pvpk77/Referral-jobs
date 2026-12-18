import { createHmac, timingSafeEqual } from 'node:crypto';

export interface GatewayOrder { id: string; amountPaise: number }

/** What billing needs from a payment provider. Razorpay in production, a fake in tests. */
export interface PaymentGateway {
  createOrder(amountPaise: number, receipt: string): Promise<GatewayOrder>;
  verifyCheckout(orderId: string, paymentId: string, signature: string): boolean;
  verifyWebhook(rawBody: string, signature: string): boolean;
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const hmac = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex');

export interface RazorpayConfig { keyId: string; keySecret: string; webhookSecret: string; fetchImpl?: typeof fetch }

export class RazorpayGateway implements PaymentGateway {
  constructor(private cfg: RazorpayConfig) {}

  async createOrder(amountPaise: number, receipt: string): Promise<GatewayOrder> {
    const f = this.cfg.fetchImpl ?? fetch;
    const res = await f('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Basic ' + Buffer.from(`${this.cfg.keyId}:${this.cfg.keySecret}`).toString('base64'),
      },
      body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, payment_capture: 1 }),
    });
    if (!res.ok) throw new Error(`razorpay order failed: ${res.status}`);
    const j = (await res.json()) as { id: string; amount: number };
    return { id: j.id, amountPaise: j.amount };
  }

  verifyCheckout(orderId: string, paymentId: string, signature: string) {
    return safeEqual(hmac(this.cfg.keySecret, `${orderId}|${paymentId}`), signature);
  }

  verifyWebhook(rawBody: string, signature: string) {
    return safeEqual(hmac(this.cfg.webhookSecret, rawBody), signature);
  }
}

export function gatewayFromEnv(env = process.env): PaymentGateway {
  const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: keySecret, RAZORPAY_WEBHOOK_SECRET: webhookSecret } = env;
  if (!keyId || !keySecret || !webhookSecret) throw new Error('Razorpay keys are not configured');
  return new RazorpayGateway({ keyId, keySecret, webhookSecret });
}

/** Test double: deterministic order ids and the same HMAC scheme as Razorpay. */
export class FakeGateway implements PaymentGateway {
  private n = 0;
  constructor(public secret = 'test-secret') {}
  async createOrder(amountPaise: number): Promise<GatewayOrder> { return { id: `order_fake_${Date.now().toString(36)}_${++this.n}`, amountPaise }; }
  verifyCheckout(o: string, p: string, s: string) { return safeEqual(hmac(this.secret, `${o}|${p}`), s); }
  verifyWebhook(raw: string, s: string) { return safeEqual(hmac(this.secret, raw), s); }
  sign(o: string, p: string) { return hmac(this.secret, `${o}|${p}`); }
  signWebhook(raw: string) { return hmac(this.secret, raw); }
}
