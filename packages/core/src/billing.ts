import type { Pool, PoolClient } from 'pg';
import { postTransaction, withTransaction } from '@rj/db';
import { writeAudit } from './audit.js';
import { DomainError, conflict, notFound } from './errors.js';
import { getSetting } from './settings.js';
import type { PaymentGateway } from './gateway.js';
import type { SessionUser } from './auth.js';
import { enqueue } from './notify.js';
import { issueInvoice } from './invoices.js';

export interface Plan { id: string; name: string; pricePaise: number; validityMonths: number; campaignLimit: number | null }

const planRow = (r: Record<string, any>): Plan => ({
  id: r.id, name: r.name, pricePaise: Number(r.price_paise), validityMonths: r.validity_months, campaignLimit: r.campaign_limit,
});

export async function listPlans(pool: Pool): Promise<{ plans: Plan[]; topupPacks: number[]; minTopupPaise: number }> {
  const p = await pool.query('select * from plans where active order by price_paise');
  const t = await pool.query('select amount_paise from topup_packs where active order by amount_paise');
  return {
    plans: p.rows.map(planRow),
    topupPacks: t.rows.map((r) => Number(r.amount_paise)),
    minTopupPaise: await getSetting(pool, 'min_topup_paise', 25000),
  };
}

export async function platformAccount(c: PoolClient | Pool, kind: 'platform_cash' | 'platform_revenue' | 'adjustment'): Promise<string> {
  const r = await c.query('select id from accounts where kind = $1', [kind]);
  return r.rows[0].id;
}

export async function brandWalletId(c: PoolClient | Pool, brandId: string): Promise<string> {
  const r = await c.query(`select id from accounts where owner_user_id = $1 and kind = 'brand_wallet'`, [brandId]);
  if (!r.rowCount) throw notFound('wallet');
  return r.rows[0].id;
}

export async function activeSubscription(c: PoolClient | Pool, brandId: string, now = new Date()) {
  const r = await c.query(
    `select s.*, p.name as plan_name, p.price_paise, p.campaign_limit, p.validity_months
       from subscriptions s join plans p on p.id = s.plan_id
      where s.brand_id = $1 and s.status = 'active' and s.expires_at > $2`, [brandId, now]);
  return r.rows[0] ?? null;
}

async function createPaymentOrder(
  pool: Pool, gw: PaymentGateway, brand: SessionUser,
  kind: 'plan' | 'upgrade' | 'topup', amountPaise: number, planId: string | null,
) {
  const rowId = (await pool.query('select gen_random_uuid() as id')).rows[0].id as string;
  const order = await gw.createOrder(amountPaise, rowId);
  await pool.query(
    `insert into payment_orders (id, brand_id, kind, plan_id, amount_paise, gateway_order_id) values ($1,$2,$3,$4,$5,$6)`,
    [rowId, brand.id, kind, planId, amountPaise, order.id]);
  return { paymentId: rowId, gatewayOrderId: order.id, amountPaise, currency: 'INR' as const };
}

const requireBrand = (u: SessionUser) => { if (u.role !== 'brand') throw new DomainError('forbidden', 'brands only', 403); };

async function getPlan(pool: Pool, planId: string): Promise<Plan> {
  const r = await pool.query('select * from plans where id = $1 and active', [planId]);
  if (!r.rowCount) throw notFound('plan');
  return planRow(r.rows[0]);
}

export async function startPlanPurchase(pool: Pool, gw: PaymentGateway, brand: SessionUser, planId: string) {
  requireBrand(brand);
  const plan = await getPlan(pool, planId);
  if (await activeSubscription(pool, brand.id)) throw conflict('has_plan', 'you already have an active plan; upgrade it instead');
  return createPaymentOrder(pool, gw, brand, 'plan', plan.pricePaise, plan.id);
}

export async function startUpgrade(pool: Pool, gw: PaymentGateway, brand: SessionUser, newPlanId: string) {
  requireBrand(brand);
  const next = await getPlan(pool, newPlanId);
  const cur = await activeSubscription(pool, brand.id);
  if (!cur) throw conflict('no_plan', 'you have no active plan');
  const diff = next.pricePaise - Number(cur.price_paise);
  if (diff <= 0) throw new DomainError('upgrade_only', 'you can only upgrade to a higher plan');
  return createPaymentOrder(pool, gw, brand, 'upgrade', diff, next.id);
}

export async function startTopup(pool: Pool, gw: PaymentGateway, brand: SessionUser, amountPaise: number) {
  requireBrand(brand);
  if (!Number.isInteger(amountPaise)) throw new DomainError('bad_amount', 'amount must be whole paise');
  const min = await getSetting(pool, 'min_topup_paise', 25000);
  if (amountPaise < min) throw new DomainError('below_minimum', `minimum top-up is ${min} paise`);
  if (!(await activeSubscription(pool, brand.id))) throw conflict('no_plan', 'buy a plan before topping up');
  return createPaymentOrder(pool, gw, brand, 'topup', amountPaise, null);
}

export interface SettleResult { status: 'paid' | 'review'; replayed: boolean }

/**
 * Apply a successful payment exactly once. Called after the checkout signature or the webhook
 * has been verified. Safe to call many times, from the browser and the webhook at once.
 */
export async function settlePayment(pool: Pool, gatewayOrderId: string, gatewayPaymentId: string, amountPaise?: number): Promise<SettleResult> {
  return withTransaction(pool, async (c) => {
    const r = await c.query('select * from payment_orders where gateway_order_id = $1 for update', [gatewayOrderId]);
    const o = r.rows[0];
    if (!o) throw notFound('payment');
    if (o.status === 'paid' || o.status === 'review') return { status: o.status, replayed: true };
    if (amountPaise !== undefined && Number(o.amount_paise) !== amountPaise) {
      await c.query(`update payment_orders set status = 'review', note = $2, gateway_payment_id = $3 where id = $1`,
        [o.id, `amount mismatch: paid ${amountPaise}, expected ${o.amount_paise}`, gatewayPaymentId]);
      return { status: 'review', replayed: false };
    }
    const amount = BigInt(o.amount_paise);
    const wallet = await brandWalletId(c, o.brand_id);
    const cash = await platformAccount(c, 'platform_cash');
    let status: 'paid' | 'review' = 'paid';
    let note: string | null = null;
    let kind: 'plan_purchase' | 'topup' = 'topup';

    if (o.kind === 'plan') {
      const plan = (await c.query('select * from plans where id = $1', [o.plan_id])).rows[0];
      if (await activeSubscription(c, o.brand_id)) {
        status = 'review'; note = 'plan paid while another plan was active; credited as top-up';
      } else {
        kind = 'plan_purchase';
        await c.query(
          `insert into subscriptions (brand_id, plan_id, expires_at) values ($1, $2, now() + make_interval(months => $3))`,
          [o.brand_id, plan.id, plan.validity_months]);
      }
    } else if (o.kind === 'upgrade') {
      const cur = await activeSubscription(c, o.brand_id);
      const next = (await c.query('select * from plans where id = $1', [o.plan_id])).rows[0];
      if (!cur || Number(next.price_paise) - Number(cur.price_paise) !== Number(o.amount_paise)) {
        status = 'review'; note = 'upgrade no longer matches the active plan; credited as top-up';
      } else {
        kind = 'plan_purchase';
        await c.query(`update subscriptions set status = 'upgraded' where id = $1`, [cur.id]);
        await c.query(
          `insert into subscriptions (brand_id, plan_id, campaigns_used, starts_at, expires_at) values ($1, $2, $3, now(), $4)`,
          [o.brand_id, next.id, cur.campaigns_used, cur.expires_at]);
      }
    }

    // Money in from outside: cash goes negative by the amount, the brand's wallet is credited.
    await postTransaction(c, {
      kind, idempotencyKey: `payment:${gatewayPaymentId}`,
      entries: [{ accountId: cash, amountPaise: -amount }, { accountId: wallet, amountPaise: amount }],
      reference: { paymentOrderId: o.id, gatewayOrderId, gatewayPaymentId, type: o.kind },
    });
    await c.query(`update payment_orders set status = $2, gateway_payment_id = $3, paid_at = now(), note = $4 where id = $1`,
      [o.id, status, gatewayPaymentId, note]);
    const invoiceNo = status === 'paid' ? await issueInvoice(c, o) : null;
    await enqueue(c, o.brand_id, status === 'paid' ? 'payment.received' : 'payment.review', { amountPaise: String(o.amount_paise), invoiceNo });
    await writeAudit(c, { actorId: null, action: `payment.${status}`, entity: 'payment_order', entityId: o.id, after: { kind: o.kind, amountPaise: o.amount_paise, invoiceNo }, reason: note ?? undefined });
    return { status, replayed: false };
  });
}

/** Browser-side confirmation: verify the checkout signature, then settle. */
export async function confirmCheckout(pool: Pool, gw: PaymentGateway, brand: SessionUser, orderId: string, paymentId: string, signature: string) {
  requireBrand(brand);
  const own = await pool.query('select 1 from payment_orders where gateway_order_id = $1 and brand_id = $2', [orderId, brand.id]);
  if (!own.rowCount) throw notFound('payment');
  if (!gw.verifyCheckout(orderId, paymentId, signature)) throw new DomainError('bad_signature', 'payment signature is invalid', 400);
  return settlePayment(pool, orderId, paymentId);
}

/** Razorpay webhook: `payment.captured` settles the order. */
export async function handleWebhook(pool: Pool, gw: PaymentGateway, rawBody: string, signature: string): Promise<{ handled: boolean }> {
  if (!gw.verifyWebhook(rawBody, signature)) throw new DomainError('bad_signature', 'invalid webhook signature', 401);
  const evt = JSON.parse(rawBody) as { event?: string; payload?: { payment?: { entity?: { id: string; order_id: string; amount: number } } } };
  if (evt.event !== 'payment.captured') return { handled: false };
  const p = evt.payload?.payment?.entity;
  if (!p?.order_id) return { handled: false };
  await settlePayment(pool, p.order_id, p.id, p.amount);
  return { handled: true };
}

export async function brandWalletView(pool: Pool, brand: SessionUser, now = new Date()) {
  requireBrand(brand);
  const w = await pool.query(`select balance_paise from accounts where owner_user_id = $1 and kind = 'brand_wallet'`, [brand.id]);
  const held = await pool.query(
    `select coalesce(sum(a.balance_paise), 0) as held from accounts a join campaigns c on c.id = a.campaign_id
      where a.kind = 'campaign_hold' and c.brand_id = $1`, [brand.id]);
  const sub = await activeSubscription(pool, brand.id, now);
  const txns = await pool.query(
    `select t.id, t.kind, t.created_at, t.note, e.amount_paise
       from ledger_entries e join ledger_transactions t on t.id = e.transaction_id
       join accounts a on a.id = e.account_id
      where a.owner_user_id = $1 and a.kind = 'brand_wallet' order by e.id desc limit 50`, [brand.id]);
  return {
    balancePaise: Number(w.rows[0]?.balance_paise ?? 0),
    heldPaise: Number(held.rows[0].held),
    subscription: sub && {
      plan: sub.plan_name, expiresAt: sub.expires_at, campaignsUsed: sub.campaigns_used,
      campaignLimit: sub.campaign_limit, campaignsLeft: sub.campaign_limit === null ? null : sub.campaign_limit - sub.campaigns_used,
    },
    transactions: txns.rows.map((t) => ({ id: t.id, kind: t.kind, at: t.created_at, amountPaise: Number(t.amount_paise), note: t.note })),
  };
}

/** Run daily: plans past their end date stop accepting new campaigns. Live campaigns keep running. */
export async function expireSubscriptions(pool: Pool, now = new Date()): Promise<number> {
  const r = await pool.query(`update subscriptions set status = 'expired' where status = 'active' and expires_at <= $1`, [now]);
  return r.rowCount ?? 0;
}
