/**
 * Unit tests for api/_razorpay.js: signature checks, plan catalogue, period
 * extension and webhook parsing. Run: node tests/unit/razorpay.test.mjs
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  PLANS, getPlan, verifyCheckoutSignature, verifyWebhookSignature,
  extendPeriod, parseWebhookEvent,
} from "../../api/_razorpay.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`  ✓ ${name}`); };
const hmac = (secret, data) => crypto.createHmac("sha256", secret).update(data).digest("hex");

console.log("razorpay helpers");

test("plan catalogue is priced server-side in paise", () => {
  assert.equal(PLANS.pro_monthly.amountPaise, 9900);
  assert.equal(PLANS.pro_yearly.periodDays, 365);
  assert.equal(getPlan("pro_monthly").code, "pro_monthly");
  assert.equal(getPlan("toString"), null, "prototype keys are not plans");
  assert.equal(getPlan("free"), null);
  assert.equal(getPlan(undefined), null);
});

test("checkout signature: valid passes, tampered fails", () => {
  const keySecret = "secret_abc";
  const signature = hmac(keySecret, "order_1|pay_1");
  assert.equal(verifyCheckoutSignature({ orderId: "order_1", paymentId: "pay_1", signature, keySecret }), true);
  assert.equal(verifyCheckoutSignature({ orderId: "order_2", paymentId: "pay_1", signature, keySecret }), false);
  assert.equal(verifyCheckoutSignature({ orderId: "order_1", paymentId: "pay_1", signature, keySecret: "other" }), false);
  assert.equal(verifyCheckoutSignature({ orderId: "order_1", paymentId: "pay_1", signature: "short", keySecret }), false);
  assert.equal(verifyCheckoutSignature({ orderId: "order_1", paymentId: "pay_1", signature, keySecret: "" }), false);
});

test("webhook signature is over the raw body", () => {
  const raw = '{"event":"order.paid","payload":{}}';
  const sig = hmac("whsec", raw);
  assert.equal(verifyWebhookSignature({ rawBody: raw, signature: sig, webhookSecret: "whsec" }), true);
  assert.equal(verifyWebhookSignature({ rawBody: raw + " ", signature: sig, webhookSecret: "whsec" }), false);
  assert.equal(verifyWebhookSignature({ rawBody: raw, signature: undefined, webhookSecret: "whsec" }), false);
});

test("extendPeriod adds to remaining Pro time, or starts from now", () => {
  const now = new Date("2026-12-19T00:00:00Z");
  const day = 86400000;
  assert.equal(extendPeriod(null, 30, now).getTime(), now.getTime() + 30 * day);
  const future = new Date(now.getTime() + 10 * day);
  assert.equal(extendPeriod(future, 30, now).getTime(), now.getTime() + 40 * day);
  const past = new Date(now.getTime() - 10 * day);
  assert.equal(extendPeriod(past, 30, now).getTime(), now.getTime() + 30 * day);
});

test("parseWebhookEvent handles order.paid, payment.captured, payment.failed", () => {
  assert.deepEqual(
    parseWebhookEvent({ event: "order.paid", payload: { order: { entity: { id: "order_1" } }, payment: { entity: { id: "pay_1", amount: 9900 } } } }),
    { kind: "paid", orderId: "order_1", paymentId: "pay_1", amountPaise: 9900 }
  );
  assert.deepEqual(
    parseWebhookEvent({ event: "payment.captured", payload: { payment: { entity: { id: "pay_2", order_id: "order_2", amount: 79900 } } } }),
    { kind: "paid", orderId: "order_2", paymentId: "pay_2", amountPaise: 79900 }
  );
  assert.equal(parseWebhookEvent({ event: "payment.failed", payload: { payment: { entity: { id: "p", order_id: "o", amount: 1 } } } }).kind, "failed");
  assert.equal(parseWebhookEvent({ event: "refund.created", payload: {} }), null);
  assert.equal(parseWebhookEvent(null), null);
});

console.log(`\n${passed} passed`);
