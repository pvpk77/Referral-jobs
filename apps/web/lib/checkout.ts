import { api } from './api';

interface Order { gatewayOrderId: string; amountPaise: number }
declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open(): void; on(e: string, f: () => void): void } } }

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load the payment window. Check your connection.'));
    document.body.appendChild(s);
  });
}

/**
 * Takes payment for an order the server created. With a Razorpay key it opens Razorpay Checkout; without one (local and staging)
 * it uses the server's test gateway so the whole flow can be tried. The server only credits the wallet after it verifies the payment.
 */
export async function payOrder(order: Order, who: { name: string; email: string }): Promise<void> {
  const key = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  if (!key) { await api('/brand/payments/dev-confirm', { body: { orderId: order.gatewayOrderId } }); return; }
  await loadScript();
  await new Promise<void>((resolve, reject) => {
    const rz = new window.Razorpay!({
      key, order_id: order.gatewayOrderId, amount: order.amountPaise, currency: 'INR', name: 'ReferralJobs',
      prefill: { name: who.name, email: who.email }, theme: { color: '#4F46E5' },
      handler: (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
        api('/brand/payments/confirm', { body: { orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature } }).then(() => resolve(), reject);
      },
      modal: { ondismiss: () => reject(new Error('Payment was cancelled.')) },
    });
    rz.open();
  });
}
