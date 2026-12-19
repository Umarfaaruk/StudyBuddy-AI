/**
 * PAYMENTS — Razorpay orders, checkout verification and webhook
 * ===============================================================
 * One function with three actions, to stay well under the Hobby plan's
 * serverless-function cap:
 *
 *   GET  /api/payments?action=plans          public price list
 *   POST /api/payments?action=create-order   signed-in: { plan: "pro_monthly" }
 *   POST /api/payments?action=verify         signed-in: Razorpay checkout result
 *   POST /api/payments?action=webhook        Razorpay → us, HMAC-signed
 *
 * SECURITY MODEL
 *   - Card / UPI details never touch this app. Razorpay's hosted Checkout
 *     collects them; we only see order and payment ids.
 *   - The price comes from PLANS on the server, never from the browser.
 *   - Pro is granted only after a signature check (checkout HMAC with the key
 *     secret, or webhook HMAC with the webhook secret) AND, on the checkout
 *     path, after Razorpay's own API confirms the payment is captured.
 *   - Granting is idempotent: the payments row flips created → paid in a
 *     single conditional UPDATE, so verify and webhook racing each other can
 *     only extend Pro once.
 *
 * ENV (Vercel → Settings → Environment Variables):
 *   RAZORPAY_KEY_ID           rzp_test_… / rzp_live_…  (safe to expose; sent to Checkout)
 *   RAZORPAY_KEY_SECRET       server only
 *   RAZORPAY_WEBHOOK_SECRET   server only, the secret typed when creating the webhook
 *   SUPABASE_SERVICE_ROLE_KEY server only; writes subscriptions/payments past RLS
 */
import { createClient } from "@supabase/supabase-js";
import { requireAuth } from "./_verifyToken.js";
import {
  PLANS,
  getPlan,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  extendPeriod,
  parseWebhookEvent,
} from "./_razorpay.js";

// Webhook signatures are computed over the raw bytes, so Vercel must not
// parse the body first. JSON for the other actions is parsed by hand below.
export const config = { api: { bodyParser: false } };

const RAZORPAY_API = "https://api.razorpay.com/v1";
const MAX_BODY_BYTES = 100_000;

function env() {
  return {
    keyId: process.env.RAZORPAY_KEY_ID?.trim() || "",
    keySecret: process.env.RAZORPAY_KEY_SECRET?.trim() || "",
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || "",
    supabaseUrl: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "",
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "",
  };
}

function adminClient() {
  const { supabaseUrl, serviceKey } = env();
  if (!supabaseUrl || !serviceKey) return null;
  return createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function readRawBody(req: any): Promise<string> {
  // Some runtimes (local dev servers) may already have parsed it.
  if (typeof req.body === "string") return req.body;
  if (req.body && typeof req.body === "object" && !(req.body instanceof Buffer)) {
    return JSON.stringify(req.body);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error("too large"), { status: 413 });
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseJson(raw: string): any {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return null;
  }
}

function razorpayAuthHeader(keyId: string, keySecret: string) {
  return "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
}

async function razorpay(path: string, init: { method?: string; body?: unknown } = {}) {
  const { keyId, keySecret } = env();
  const resp = await fetch(`${RAZORPAY_API}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: razorpayAuthHeader(keyId, keySecret),
      "Content-Type": "application/json",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(20_000),
  });
  const data: any = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    console.error(`[payments] razorpay ${path} → ${resp.status}: ${JSON.stringify(data?.error ?? data).slice(0, 300)}`);
    throw Object.assign(new Error("razorpay request failed"), { status: 502 });
  }
  return data;
}

/**
 * Mark an order paid and extend the owner's Pro period. Returns true if THIS
 * call granted it, false if it was already granted (or the order is unknown).
 */
async function grantForOrder(
  sb: any,
  orderId: string,
  paymentId: string,
  amountPaise?: number
): Promise<{ granted: boolean; periodEnd?: string }> {
  const { data: rows, error } = await sb
    .from("payments")
    .update({ status: "paid", razorpay_payment_id: paymentId, paid_at: new Date().toISOString() })
    .eq("razorpay_order_id", orderId)
    .neq("status", "paid")
    .select("user_id, period_days, amount_paise");
  if (error) throw error;
  const row = rows?.[0];
  if (!row) return { granted: false };

  if (typeof amountPaise === "number" && Number.isFinite(amountPaise) && amountPaise < row.amount_paise) {
    // Should be impossible (Razorpay enforces the order amount), but never
    // grant Pro for an underpayment. Leave a loud trail instead.
    console.error(`[payments] amount mismatch on ${orderId}: got ${amountPaise}, expected ${row.amount_paise}`);
    await sb.from("payments").update({ status: "failed" }).eq("razorpay_order_id", orderId);
    return { granted: false };
  }

  const { data: sub } = await sb
    .from("subscriptions")
    .select("plan, current_period_end")
    .eq("user_id", row.user_id)
    .maybeSingle();
  const activeEnd = sub?.plan === "pro" ? sub.current_period_end : null;
  const periodEnd = extendPeriod(activeEnd, row.period_days).toISOString();

  const { error: upErr } = await sb.from("subscriptions").upsert(
    {
      user_id: row.user_id,
      plan: "pro",
      current_period_end: periodEnd,
      last_payment_id: paymentId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  if (upErr) throw upErr;
  return { granted: true, periodEnd };
}

// ── Actions ─────────────────────────────────────────────────────────────────

async function createOrder(req: any, res: any) {
  const caller = await requireAuth(req, res);
  if (!caller) return;
  if ((caller as any).unverified) {
    return res.status(503).json({ error: "Payments are not configured yet." });
  }

  const { keyId, keySecret } = env();
  const sb = adminClient();
  if (!keyId || !keySecret || !sb) {
    console.error("[payments] missing RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / SUPABASE_SERVICE_ROLE_KEY");
    return res.status(503).json({ error: "Payments are not configured yet." });
  }

  const body = parseJson(await readRawBody(req));
  const plan = getPlan(body?.plan);
  if (!plan) return res.status(400).json({ error: "Unknown plan" });

  const order = await razorpay("/orders", {
    method: "POST",
    body: {
      amount: plan.amountPaise,
      currency: "INR",
      // Razorpay caps receipt at 40 chars.
      receipt: `sb_${caller.uid.slice(0, 8)}_${Date.now()}`,
      notes: { user_id: caller.uid, plan_code: plan.code },
    },
  });

  const { error } = await sb.from("payments").insert({
    user_id: caller.uid,
    razorpay_order_id: order.id,
    plan_code: plan.code,
    amount_paise: plan.amountPaise,
    currency: "INR",
    period_days: plan.periodDays,
  });
  if (error) throw error;

  return res.status(200).json({
    orderId: order.id,
    amount: plan.amountPaise,
    currency: "INR",
    keyId,
    plan: plan.code,
    label: plan.label,
  });
}

async function verifyPayment(req: any, res: any) {
  const caller = await requireAuth(req, res);
  if (!caller) return;

  const { keySecret } = env();
  const sb = adminClient();
  if (!keySecret || !sb) return res.status(503).json({ error: "Payments are not configured yet." });

  const body = parseJson(await readRawBody(req));
  const orderId = body?.razorpay_order_id;
  const paymentId = body?.razorpay_payment_id;
  const signature = body?.razorpay_signature;

  if (!verifyCheckoutSignature({ orderId, paymentId, signature, keySecret })) {
    return res.status(400).json({ error: "Payment could not be verified." });
  }

  // The order must belong to the person asking.
  const { data: order } = await sb
    .from("payments")
    .select("user_id, status")
    .eq("razorpay_order_id", orderId)
    .maybeSingle();
  if (!order || order.user_id !== caller.uid) {
    return res.status(404).json({ error: "Order not found." });
  }

  if (order.status !== "paid") {
    // A valid signature proves the payment was AUTHORIZED. Make sure money
    // actually moved: capture it if the account is not on auto-capture, so we
    // never hand out Pro for a payment Razorpay later auto-refunds.
    let payment = await razorpay(`/payments/${encodeURIComponent(paymentId)}`);
    if (payment.order_id !== orderId) {
      return res.status(400).json({ error: "Payment could not be verified." });
    }
    if (payment.status === "authorized") {
      payment = await razorpay(`/payments/${encodeURIComponent(paymentId)}/capture`, {
        method: "POST",
        body: { amount: payment.amount, currency: payment.currency },
      });
    }
    if (payment.status !== "captured") {
      return res.status(402).json({ error: "Payment is not complete yet. If money was deducted, Pro will activate within a few minutes." });
    }
    await grantForOrder(sb, orderId, paymentId, Number(payment.amount));
  }

  const { data: sub } = await sb
    .from("subscriptions")
    .select("plan, current_period_end")
    .eq("user_id", caller.uid)
    .maybeSingle();
  return res.status(200).json({ ok: true, plan: sub?.plan ?? "pro", currentPeriodEnd: sub?.current_period_end ?? null });
}

async function webhook(req: any, res: any) {
  const { webhookSecret } = env();
  const sb = adminClient();
  if (!webhookSecret || !sb) {
    console.error("[payments] webhook hit but RAZORPAY_WEBHOOK_SECRET / service key missing");
    return res.status(503).json({ error: "not configured" });
  }

  const raw = await readRawBody(req);
  const signature = req.headers["x-razorpay-signature"];
  if (!verifyWebhookSignature({ rawBody: raw, signature, webhookSecret })) {
    return res.status(400).json({ error: "invalid signature" });
  }

  const event = parseJson(raw);
  const parsed = parseWebhookEvent(event);
  if (!parsed) return res.status(200).json({ ok: true, ignored: event?.event ?? null });

  if (parsed.kind === "paid" && parsed.paymentId) {
    const result = await grantForOrder(sb, parsed.orderId, parsed.paymentId, parsed.amountPaise);
    return res.status(200).json({ ok: true, granted: result.granted });
  }
  if (parsed.kind === "failed") {
    await sb.from("payments").update({ status: "failed" })
      .eq("razorpay_order_id", parsed.orderId).eq("status", "created");
  }
  return res.status(200).json({ ok: true });
}

export default async function handler(req: any, res: any) {
  const action = String(req.query?.action ?? "");
  try {
    if (action === "plans" && req.method === "GET") {
      res.setHeader("Cache-Control", "public, max-age=300");
      return res.status(200).json({
        plans: Object.values(PLANS).map((p) => ({
          code: p.code, label: p.label, amountPaise: p.amountPaise, periodDays: p.periodDays,
        })),
        configured: Boolean(env().keyId),
      });
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Method not allowed" });
    }
    if (action === "create-order") return await createOrder(req, res);
    if (action === "verify") return await verifyPayment(req, res);
    if (action === "webhook") return await webhook(req, res);
    return res.status(404).json({ error: "Unknown action" });
  } catch (error: any) {
    const status = error?.status && Number.isInteger(error.status) ? error.status : 500;
    console.error(`[payments] ${action} failed:`, error?.message || error);
    return res.status(status).json({ error: status === 413 ? "Request too large" : "Payment service error. Please try again." });
  }
}
