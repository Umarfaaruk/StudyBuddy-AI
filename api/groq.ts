 
/**
 * GROQ PROXY — hardened for production
 * =====================================
 * This is the only publicly reachable AI endpoint, so it enforces:
 *
 *  1. MODEL ALLOWLIST — only the models the app actually uses can be
 *     requested. Prevents anyone from using our API key against arbitrary
 *     (more expensive / higher-quota) models.
 *  2. PAYLOAD CAPS — max 24 messages, 60 000 total chars, 200 KB raw body.
 *     Prevents accidental or malicious token-bomb requests that burn quota.
 *  3. PARAMETER CLAMPS — temperature forced to 0–1, max_tokens to 1–4096.
 *  4. UPSTREAM TIMEOUT — 55 s (Vercel function limit is 60 s). A hung Groq
 *     connection times out cleanly instead of consuming a function slot.
 *  5. RETRY-AFTER PASSTHROUGH — on 429 the client's backoff uses Groq's real
 *     retry hint rather than guessing.
 */

import { requireAuth } from "./_verifyToken.js";
import { allowForUser } from "./_rateLimit.js";
import { consumeAiRequest, refundAiRequest } from "./_aiQuota.js";
import { STUDY_ONLY_POLICY, STUDY_REFUSAL_MESSAGE, isEntertainmentAsk, isMaterialClassifierRequest } from "./_studyGuard.js";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

/**
 * Only models the app uses. Anything else is rejected with 400.
 *
 * THIS LIST GOES STALE. That is not hypothetical — it has now happened twice:
 *
 *   1. llama-3.3-70b-versatile, llama-3.1-8b-instant and llama-4-scout were
 *      retired, killing every AI feature. Replaced with the compound models.
 *   2. groq/compound and groq/compound-mini were then retired in turn, killing
 *      them all again. Confirmed by `npm run verify:models`.
 *
 * Both times the symptom was a generic "AI request failed" with nothing in the
 * logs, because a retired model returns a normal HTTP error and the key keeps
 * working. Both times it was found by a person, not a check.
 *
 * The Daily checks workflow now runs the model comparison every morning, so a
 * third retirement should arrive as a red build rather than a broken tutor.
 *
 * Verified live against GET /openai/v1/models before being written here.
 */
const ALLOWED_MODELS = new Set([
  "openai/gpt-oss-120b",                // default - chat, doubts, summaries
  "openai/gpt-oss-20b",                 // fast JSON work, lower quota pressure
  "qwen/qwen3.8-27b",                   // reads photos of questions
]);

/**
 * NOTE FOR EDITORS: tests/verify-integrations.mjs parses the allowlist by
 * taking every double-quoted string between the text ALLOWED_MODELS and the
 * text DEFAULT_MODEL. Any "quoted phrase" in the comments BETWEEN them is read
 * as a model name and reported as retired. Keep prose in this gap quote-free.
 */

/**
 * gpt-oss IS the default now, reversing the advice that used to sit here. That
 * advice was not wrong, it was just outranked: a tutor with imperfect
 * formatting beats a tutor that returns 404 to every student.
 *
 * What was tried first: llama-3.3-70b-versatile and llama-3.1-8b-instant.
 * Production rejected both with
 *   404 model_not_found - does not exist, or no access on this account
 * and the rejection survived syncing the local and Vercel API keys, so those
 * models are genuinely unavailable to this account rather than mis-keyed.
 *
 * These two are not a guess either. `npm run verify:models` compared the whole
 * allowlist against Groq's live catalogue and reported RETIRED for exactly
 * groq/compound and groq/compound-mini — the gpt-oss pair was checked in the
 * same pass and came back live.
 *
 * KNOWN COSTS, carried over from the old note and still true:
 *   - gpt-oss spends output tokens on reasoning before emitting text, so a
 *     SHORT max_tokens can return an empty string. Mitigated here: aiService
 *     defaults maxTokens to 4096, which is MAX_TOKENS_CAP, so there is
 *     headroom. If a caller ever lowers it, watch for blank answers.
 *   - It renders formulae as LaTeX (\(F=ma\)) which this UI does not typeset,
 *     so physics answers may show raw markup. Cosmetic, not a failure.
 *
 * Revisit once the live catalogue has actually been read rather than relayed.
 */
const DEFAULT_MODEL = "openai/gpt-oss-120b";
const MAX_MESSAGES = 24;
const MAX_TOTAL_CHARS = 60_000;          // text-only requests
const MAX_BODY_BYTES = 200_000;          // text-only requests
const MAX_BODY_BYTES_VISION = 4_400_000; // vision requests carry a base64 image
                                          // (Vercel's own body limit is ~4.5 MB)
const MAX_TOKENS_CAP = 4096;
const UPSTREAM_TIMEOUT_MS = 55_000;

/** True if any message carries image parts (Camera Q&A vision requests) */
function isVisionPayload(messages: any[]): boolean {
  return messages.some(
    (m) => Array.isArray(m?.content) && m.content.some((p: any) => p?.type === "image_url")
  );
}

function getApiKey(): string {
  const key =
    process.env.GROQ_API_KEY?.trim() ||
    process.env.VITE_GROQ_API_KEY?.trim();
  if (!key) {
    throw new Error(
      "Server is missing GROQ_API_KEY. Set it in Vercel env vars or .env.local."
    );
  }
  return key;
}

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

function sanitizeUpstreamError(status: number): string {
  if (status === 429) return "AI service is busy. Please try again in a moment.";
  if (status === 504) return "AI provider timed out. Please try again.";
  if (status >= 500) return "AI service temporarily unavailable. Please try again.";
  if (status === 401 || status === 403) return "Authentication required.";
  return "AI request failed. Please try again.";
}

/**
 * WHY THIS LOGS BUT THE CLIENT RESPONSE DOES NOT
 * ==============================================
 * sanitizeUpstreamError deliberately gives the browser a vague message: the
 * provider's raw error can name models, quotas and account details that have no
 * business reaching an end user.
 *
 * The cost of that was paid in production. The AI tutor started failing with a
 * generic "Something went wrong", and because the only non-OK path returned the
 * sanitised string and logged NOTHING, the runtime logs showed healthy-looking
 * requests and no error at all. A 400 for a retired model, a 401 for a revoked
 * key and a 404 for a bad path were indistinguishable from outside.
 *
 * So: say nothing useful to the client, say everything to stderr. The body is
 * truncated because provider errors can be long, and this is a log line, not an
 * archive.
 */
async function logUpstreamFailure(upstream: any, model: string, streamed: boolean) {
  let detail = "";
  try {
    detail = (await upstream.text()).slice(0, 500);
  } catch {
    detail = "(body unreadable)";
  }
  console.error(
    `[groq] upstream rejected: status=${upstream.status} ${upstream.statusText || ""} ` +
      `model=${model} stream=${streamed} body=${detail}`
  );
}

/**
 * Answer with the study-only refusal in the same shape Groq would, so every
 * caller (streaming or not) shows it like a normal reply.
 */
function sendStudyRefusal(res: any, model: string, stream: boolean) {
  if (stream) {
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    const chunk = { choices: [{ index: 0, delta: { content: STUDY_REFUSAL_MESSAGE } }] };
    res.write(`data: ${JSON.stringify(chunk)}\n\n`);
    res.write("data: [DONE]\n\n");
    res.end();
    return;
  }
  return res.status(200).json({
    model,
    choices: [{ index: 0, message: { role: "assistant", content: STUDY_REFUSAL_MESSAGE }, finish_reason: "stop" }],
  });
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  // ── Authentication: only signed-in StudyBudieai users may spend our AI quota ──
  const caller = await requireAuth(req, res);
  if (!caller) return; // requireAuth already wrote the 401 response

  let refund: () => Promise<void> = () => Promise.resolve();

  try {
    const rawBody = typeof req.body === "string" ? req.body : JSON.stringify(req.body ?? {});
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const { messages, temperature = 0.7, max_tokens, maxTokens, stream = false, model, purpose } = body ?? {};

    // ── Message validation ───────────────────────────────────
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "messages must be a non-empty array" });
    }
    if (messages.length > MAX_MESSAGES) {
      return res.status(400).json({ error: `Too many messages (max ${MAX_MESSAGES})` });
    }

    const vision = isVisionPayload(messages);

    // ── Body size guard (vision requests carry a base64 image) ──
    if (rawBody.length > (vision ? MAX_BODY_BYTES_VISION : MAX_BODY_BYTES)) {
      return res.status(413).json({ error: "Request body too large" });
    }

    // ── Text char cap (image parts excluded from the count) ──
    let totalChars = 0;
    for (const m of messages) {
      if (!m || typeof m !== "object" || typeof m.role !== "string") {
        return res.status(400).json({ error: "Each message needs a role and content" });
      }
      if (typeof m.content === "string") {
        totalChars += m.content.length;
      } else if (Array.isArray(m.content)) {
        for (const part of m.content) {
          if (part?.type === "text" && typeof part.text === "string") {
            totalChars += part.text.length;
          }
        }
      }
    }
    if (totalChars > MAX_TOTAL_CHARS) {
      return res.status(400).json({ error: `Combined message content too large (max ${MAX_TOTAL_CHARS} chars)` });
    }

    // ── Model allowlist ──────────────────────────────────────
    const requestedModel = typeof model === "string" && model.trim() ? model.trim() : DEFAULT_MODEL;
    if (!ALLOWED_MODELS.has(requestedModel)) {
      return res.status(400).json({ error: `Model not allowed: ${requestedModel}` });
    }

    // ── Parameter clamps ─────────────────────────────────────
    // `|| 0.7` would turn a requested 0 into 0.7.
    const requestedTemperature = Number(temperature);
    const safeTemperature = clamp(Number.isFinite(requestedTemperature) ? requestedTemperature : 0.7, 0, 1);
    const tokenLimit = clamp(Number(max_tokens || maxTokens) || MAX_TOKENS_CAP, 1, MAX_TOKENS_CAP);

    // ── Study-only gate: plain entertainment asks get the refusal directly ──
    // Classifier calls (purpose "classify") carry document excerpts, not typed
    // asks, so the keyword gate would misread them. Only a request shaped
    // exactly like the classifier's skips it, and the model still gets the
    // study-only policy below.
    const isClassifier = purpose === "classify" && isMaterialClassifierRequest(messages);
    if (!isClassifier && isEntertainmentAsk(messages)) {
      return sendStudyRefusal(res, requestedModel, stream);
    }

    // ── Abuse limit (every plan, including Pro) ──────────────
    if (!(await allowForUser(req, res, "ai"))) return;

    // ── Plan allowance (free tier: N AI requests per day) ───
    // Checked AFTER validation and the study-only gate, so a malformed or
    // refused request never costs a credit, and BEFORE the upstream call so an
    // over-limit request costs us nothing.
    const quota = await consumeAiRequest(req);
    if (quota && !quota.allowed) {
      return res.status(402).json({
        error: "Daily free AI limit reached. Upgrade to Pro for unlimited AI help.",
        code: "quota_exceeded",
        used: quota.used,
        limit: quota.daily_limit,
      });
    }
    if (quota?.allowed && !quota.is_pro) refund = () => refundAiRequest(req);

    // ── Upstream call with timeout ───────────────────────────
    const upstream = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getApiKey()}`,
      },
      body: JSON.stringify({
        model: requestedModel,
        // Study-only policy goes first on every request, server-side, so no
        // feature (or a crafted client call) can turn the app into a lyrics
        // or movie-gossip bot. See api/_studyGuard.js.
        messages: [{ role: "system", content: STUDY_ONLY_POLICY }, ...messages],
        temperature: safeTemperature,
        max_tokens: tokenLimit,
        // The photo model writes its thinking into the answer unless told not to.
        ...(requestedModel === "qwen/qwen3.8-27b" ? { reasoning_format: "hidden" } : {}),
        stream,
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    // Pass Groq's real retry hint to the client so backoff is accurate
    if (upstream.status === 429) {
      const retryAfter = upstream.headers.get("retry-after");
      if (retryAfter) res.setHeader("Retry-After", retryAfter);
    }

    if (stream) {
      if (!upstream.ok || !upstream.body) {
        await logUpstreamFailure(upstream, requestedModel, true);
        await refund();
        return res.status(upstream.status).json({ error: sanitizeUpstreamError(upstream.status) });
      }

      res.statusCode = 200;
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");

      const reader = upstream.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
      res.end();
      return;
    }

    // Checked BEFORE .json(): reading the body consumes it, and the error text
    // is the only thing that explains the failure.
    if (!upstream.ok) {
      await logUpstreamFailure(upstream, requestedModel, false);
      await refund();
      return res.status(upstream.status).json({ error: sanitizeUpstreamError(upstream.status) });
    }

    const data: any = await upstream.json().catch(async () => {
      const text = await upstream.text();
      return { error: { message: text || "Invalid upstream response" } };
    });

    return res.status(200).json(data);
  } catch (error: any) {
    await refund();
    // A stream that breaks midway already sent its headers, so the status can't
    // change. Say it in the stream: the app must not keep half an answer as a
    // full one (src/lib/aiStreamReader.ts).
    if (res.headersSent) {
      console.error("[groq] stream interrupted:", error?.message || error);
      return res.end('\n\ndata: {"error":{"message":"stream interrupted"}}\n\n');
    }
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      return res.status(504).json({ error: "AI provider timed out. Please try again." });
    }
    console.error("[groq] handler error:", error?.message || error);
    return res.status(500).json({ error: "Internal server error" });
  }
}
