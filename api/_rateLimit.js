/**
 * ABUSE LIMITS
 * ============
 * allowForUser: per-account limit for signed-in endpoints that spend a paid
 *   quota. Counted in the database (check_rate_limit, migration 0023), so it
 *   holds across every serverless instance. FAILS OPEN, for the same reason as
 *   _aiQuota.js: a counter outage must not take the tutor down.
 *
 * allowForIp: small in-memory limit for the public endpoints, which have no
 *   account to count against. Each warm instance counts separately, so this
 *   slows a flood down rather than stopping it; the Vercel firewall in front is
 *   the real defence there.
 */
import { clientFor } from "./_aiQuota.js";

export async function allowForUser(req, res, bucket) {
  const sb = clientFor(req);
  if (!sb) return true;
  try {
    const { data, error } = await sb.rpc("check_rate_limit", { p_bucket: bucket });
    if (error) {
      console.warn(`[rate-limit] ${bucket} check failed, allowing request:`, error.message);
      return true;
    }
    if (data !== false) return true;
  } catch (e) {
    console.warn(`[rate-limit] ${bucket} check threw, allowing request:`, e?.message || e);
    return true;
  }
  res.setHeader("Retry-After", "60");
  res.status(429).json({ error: "Too many requests. Please wait a minute and try again." });
  return false;
}

const WINDOW_MS = 60_000;
const MAX_TRACKED = 5_000;
const hits = new Map();

export function allowForIp(req, name, maxPerMinute, now = Date.now()) {
  // Set by Vercel's proxy, which overwrites any value the caller sends.
  const ip = String(req.headers?.["x-real-ip"] || req.headers?.["x-forwarded-for"] || "")
    .split(",")[0].trim();
  if (!ip) return true;

  if (hits.size >= MAX_TRACKED) {
    for (const [k, v] of hits) if (now - v.start >= WINDOW_MS) hits.delete(k);
    if (hits.size >= MAX_TRACKED) hits.clear();
  }

  const key = `${name}|${ip}`;
  const entry = hits.get(key);
  if (!entry || now - entry.start >= WINDOW_MS) {
    hits.set(key, { start: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= maxPerMinute;
}
