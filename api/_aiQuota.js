/**
 * DAILY AI ALLOWANCE (free tier) — used by api/groq.ts
 * =====================================================
 * Calls the consume_ai_request() / refund_ai_request() database functions
 * (migration 0021) AS THE STUDENT, using their own access token with the anon
 * key. No service-role key is needed: the functions are SECURITY DEFINER and
 * keyed on auth.uid(), so a caller can only ever touch their own counter.
 *
 * FAILS OPEN. If the migration is not applied yet, Supabase is unreachable, or
 * the server has no Supabase config, the request is allowed and a warning is
 * logged. A metering gap must never take the AI tutor down for everyone; the
 * daily limit is a business rule, not a security boundary (auth still is).
 */
import { createClient } from "@supabase/supabase-js";

function bearer(req) {
  const header = req.headers?.authorization || req.headers?.Authorization || "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : "";
}

/** Supabase client acting as the calling student (null if that is not possible). */
export function clientFor(req) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const token = bearer(req);
  if (!url || !anon || !token) return null;
  return createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

/**
 * @returns {Promise<{allowed:boolean, used:number, daily_limit:number|null, is_pro:boolean} | null>}
 *   null means "not metered" (fail-open).
 */
export async function consumeAiRequest(req) {
  const sb = clientFor(req);
  if (!sb) return null;
  try {
    const { data, error } = await sb.rpc("consume_ai_request");
    if (error) {
      console.warn("[quota] consume_ai_request failed, allowing request:", error.message);
      return null;
    }
    const row = Array.isArray(data) ? data[0] : data;
    return row ?? null;
  } catch (e) {
    console.warn("[quota] consume_ai_request threw, allowing request:", e?.message || e);
    return null;
  }
}

export async function refundAiRequest(req) {
  const sb = clientFor(req);
  if (!sb) return;
  try {
    await sb.rpc("refund_ai_request");
  } catch {
    // Best effort; losing one refund costs a student one request.
  }
}
