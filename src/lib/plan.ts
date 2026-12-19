/**
 * PLANS & CHECKOUT (client side)
 * ===============================
 * Free vs Pro, what the student has used today, and the Razorpay checkout
 * flow. The client is NEVER the authority: limits are enforced by the database
 * (migration 0021) and /api/groq, and Pro is granted only by /api/payments
 * after it verifies Razorpay's signature. Everything here is display + flow.
 *
 * Card/UPI details are typed into Razorpay's own hosted Checkout window, never
 * into a form of ours.
 */
import { supabase } from "@/lib/supabase";
import { getAuthHeaders } from "@/lib/authHeaders";

export type PlanCode = "pro_monthly" | "pro_yearly";

export interface PlanOption {
  code: PlanCode;
  label: string;
  amountPaise: number;
  periodDays: number;
}

/**
 * Display copy only. The server's PLANS in api/_razorpay.js is what is
 * actually charged; fetchPlanOptions() replaces these with the live values.
 */
export const DEFAULT_PLAN_OPTIONS: PlanOption[] = [
  { code: "pro_monthly", label: "Pro Monthly", amountPaise: 9900, periodDays: 30 },
  { code: "pro_yearly", label: "Pro Yearly", amountPaise: 79900, periodDays: 365 },
];

/** Shown on the pricing page. Keep in step with private.plan_limits(). */
export const FREE_AI_PER_DAY = 20;
export const FREE_MOCKS_PER_MONTH = 1;

export const formatRupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

export async function fetchPlanOptions(): Promise<{ plans: PlanOption[]; configured: boolean }> {
  try {
    const resp = await fetch("/api/payments?action=plans");
    if (!resp.ok) throw new Error(String(resp.status));
    const data = await resp.json();
    if (!Array.isArray(data?.plans) || data.plans.length === 0) throw new Error("empty");
    return { plans: data.plans, configured: Boolean(data.configured) };
  } catch {
    return { plans: DEFAULT_PLAN_OPTIONS, configured: false };
  }
}

export interface MyPlan {
  plan: "free" | "pro";
  currentPeriodEnd: string | null;
  aiUsedToday: number;
  aiDailyLimit: number | null;
  mocksUsedThisMonth: number;
  mocksMonthlyLimit: number | null;
}

/**
 * Current plan and usage. Returns null if the plan tables are not deployed
 * yet, so the app behaves exactly as before rather than showing errors.
 */
export async function fetchMyPlan(): Promise<MyPlan | null> {
  const { data, error } = await supabase.rpc("get_my_plan");
  if (error) {
    if (import.meta.env.DEV) console.warn("[plan] get_my_plan unavailable:", error.message);
    return null;
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return {
    plan: row.plan === "pro" ? "pro" : "free",
    currentPeriodEnd: row.current_period_end ?? null,
    aiUsedToday: row.ai_used_today ?? 0,
    aiDailyLimit: row.ai_daily_limit ?? null,
    mocksUsedThisMonth: row.mocks_used_this_month ?? 0,
    mocksMonthlyLimit: row.mocks_monthly_limit ?? null,
  };
}

// ── Upgrade prompt, opened from anywhere ────────────────────────────────────

export type UpgradeReason = "ai_limit" | "mock_limit" | "manual";
const UPGRADE_EVENT = "studybuddy:upgrade";

/** Open the upgrade modal (rendered once by <UpgradeProvider/>). */
export function requestUpgrade(reason: UpgradeReason = "manual") {
  window.dispatchEvent(new CustomEvent(UPGRADE_EVENT, { detail: { reason } }));
}

export function onUpgradeRequested(cb: (reason: UpgradeReason) => void): () => void {
  const handler = (e: Event) => cb(((e as CustomEvent).detail?.reason as UpgradeReason) ?? "manual");
  window.addEventListener(UPGRADE_EVENT, handler);
  return () => window.removeEventListener(UPGRADE_EVENT, handler);
}

/** True for the database's mock-limit refusal (see enforce_mock_limit). */
export function isMockLimitError(err: unknown): boolean {
  const msg = (err as { message?: string })?.message ?? String(err);
  return /mock_limit_reached/.test(msg);
}

// ── Razorpay Checkout ───────────────────────────────────────────────────────

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
let checkoutScript: Promise<void> | null = null;

function loadCheckoutScript(): Promise<void> {
  if ((window as any).Razorpay) return Promise.resolve();
  if (checkoutScript) return checkoutScript;
  checkoutScript = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = CHECKOUT_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      checkoutScript = null;
      reject(new Error("Could not load Razorpay. Check your connection and try again."));
    };
    document.body.appendChild(s);
  });
  return checkoutScript;
}

async function postJson(url: string, body: unknown) {
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await getAuthHeaders()) },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data?.error || "Payment service error. Please try again.");
  return data;
}

export type CheckoutResult =
  | { status: "success"; currentPeriodEnd: string | null }
  | { status: "dismissed" };

/**
 * Create an order on our server, open Razorpay Checkout, then have the server
 * verify the result. Resolves "dismissed" if the student closes the window.
 */
export async function startCheckout(
  plan: PlanCode,
  prefill: { name?: string; email?: string } = {}
): Promise<CheckoutResult> {
  const [order] = await Promise.all([
    postJson("/api/payments?action=create-order", { plan }),
    loadCheckoutScript(),
  ]);

  return new Promise<CheckoutResult>((resolve, reject) => {
    const Razorpay = (window as any).Razorpay;
    const rzp = new Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: "StudyBuddy AI",
      description: order.label,
      prefill: { name: prefill.name, email: prefill.email },
      theme: { color: "#29ABE2" },
      handler: async (resp: {
        razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string;
      }) => {
        try {
          const result = await postJson("/api/payments?action=verify", resp);
          resolve({ status: "success", currentPeriodEnd: result.currentPeriodEnd ?? null });
        } catch (e) {
          reject(e);
        }
      },
      modal: { ondismiss: () => resolve({ status: "dismissed" }) },
    });
    rzp.on("payment.failed", (resp: any) => {
      // Razorpay keeps its window open so the student can retry with another
      // method; we only log. Closing it resolves "dismissed" above.
      console.warn("[checkout] payment failed:", resp?.error?.description);
    });
    rzp.open();
  });
}
