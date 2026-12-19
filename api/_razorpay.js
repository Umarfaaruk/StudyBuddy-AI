/**
 * RAZORPAY HELPERS (pure, no network) — shared by api/payments.ts and tests
 * ===========================================================================
 * Prices live HERE, on the server. The browser only ever sends a plan code;
 * it never says how much to charge. If a price changes, change PLANS and the
 * pricing page picks it up from /api/payments?action=plans.
 */
import crypto from "node:crypto";

/** Amounts are in paise (₹1 = 100 paise), which is what Razorpay expects. */
export const PLANS = Object.freeze({
  pro_monthly: Object.freeze({
    code: "pro_monthly",
    label: "Pro Monthly",
    amountPaise: 9900,
    periodDays: 30,
  }),
  pro_yearly: Object.freeze({
    code: "pro_yearly",
    label: "Pro Yearly",
    amountPaise: 79900,
    periodDays: 365,
  }),
});

export function getPlan(code) {
  return typeof code === "string" && Object.prototype.hasOwnProperty.call(PLANS, code)
    ? PLANS[code]
    : null;
}

function hmacHex(secret, data) {
  return crypto.createHmac("sha256", secret).update(data).digest("hex");
}

function safeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
  } catch {
    return false;
  }
}

/**
 * Checkout success signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret).
 * Proves the payment id really came from Razorpay for OUR order.
 */
export function verifyCheckoutSignature({ orderId, paymentId, signature, keySecret }) {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  return safeEqualHex(hmacHex(keySecret, `${orderId}|${paymentId}`), signature);
}

/**
 * Webhook signature: HMAC_SHA256(raw request body, webhook_secret), sent in
 * the X-Razorpay-Signature header. Must be computed over the RAW bytes, which
 * is why api/payments.ts turns off Vercel's body parser.
 */
export function verifyWebhookSignature({ rawBody, signature, webhookSecret }) {
  if (!rawBody || !signature || !webhookSecret) return false;
  return safeEqualHex(hmacHex(webhookSecret, rawBody), signature);
}

/**
 * New Pro end date. Paying while Pro is still active ADDS to the remaining
 * time instead of throwing it away.
 */
export function extendPeriod(currentEnd, periodDays, now = new Date()) {
  const current = currentEnd ? new Date(currentEnd) : null;
  const base = current && current.getTime() > now.getTime() ? current : now;
  return new Date(base.getTime() + periodDays * 24 * 60 * 60 * 1000);
}

/**
 * Pull (orderId, paymentId, amount, status) out of a webhook event, or null
 * for events we do not act on.
 */
export function parseWebhookEvent(event) {
  const type = event?.event;
  const payment = event?.payload?.payment?.entity;
  const order = event?.payload?.order?.entity;
  if (type === "order.paid" && order?.id && payment?.id) {
    return { kind: "paid", orderId: order.id, paymentId: payment.id, amountPaise: Number(payment.amount) };
  }
  if (type === "payment.captured" && payment?.order_id && payment?.id) {
    return { kind: "paid", orderId: payment.order_id, paymentId: payment.id, amountPaise: Number(payment.amount) };
  }
  if (type === "payment.failed" && payment?.order_id) {
    return { kind: "failed", orderId: payment.order_id, paymentId: payment.id ?? null, amountPaise: Number(payment.amount) };
  }
  return null;
}
