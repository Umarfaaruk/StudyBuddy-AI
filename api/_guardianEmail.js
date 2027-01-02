/**
 * GUARDIAN CONSENT EMAIL
 * ======================
 * Sends the guardian the private link that confirms or refuses consent.
 * Used by onboarding (first send) and api/guardian-consent.ts (send again).
 *
 * The recipient is an address a student typed, so sends are limited per
 * account, and the names a student typed are stripped to plain name characters:
 * nobody should be able to use this to mail their own text to a stranger.
 *
 * Plain .js with a sibling .d.ts, like the other shared api/ modules.
 */
import { Resend } from "resend";

export const RESEND_WAIT_MS = 2 * 60 * 1000;
export const MAX_SENDS = 5;
export const LINK_VALID_MS = 30 * 24 * 60 * 60 * 1000;

const APP_URL = () =>
  (
    process.env.PUBLIC_APP_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "")
  ).replace(/\/+$/, "");

/** Letters (any script), marks, spaces, apostrophes and hyphens only. */
export function safeName(value, fallback) {
  const cleaned = String(value ?? "")
    .replace(/[^\p{L}\p{M}\s'’-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 50)
    .trim();
  return cleaned || fallback;
}

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function guardianEmailContent({ guardianName, studentName, link }) {
  const guardian = safeName(guardianName, "Parent or guardian");
  const student = safeName(studentName, "A student");
  const subject = `${student} needs your permission to use StudyBudieai`;
  const text = [
    `Hello ${guardian},`,
    "",
    `${student} created an account on StudyBudieai, an exam preparation app, and named you as their parent or guardian. They are under 18, so we need your permission to keep their information.`,
    "",
    "Open this link to agree or refuse:",
    link,
    "",
    "The link works for 30 days. Please do not forward this email.",
    "If you do not know this student, open the link and choose \"I do not agree\".",
    "",
    "Questions? Write to support@studybudieai.com.",
  ].join("\n");
  const g = escapeHtml(guardian);
  const s = escapeHtml(student);
  const href = escapeHtml(link);
  const html = `<!doctype html><html><body style="margin:0;background:#f3f4f6;font-family:Inter,Arial,sans-serif;">
  <div style="max-width:560px;margin:0 auto;padding:24px;">
    <div style="background:#fff;border-radius:18px;overflow:hidden;">
      <div style="background:#0F172A;padding:24px 28px;color:#fff;">
        <div style="font-size:13px;color:#cbd5e1;">StudyBudieai</div>
        <h1 style="margin:6px 0 0;font-size:22px;">${s} needs your permission</h1>
      </div>
      <div style="padding:24px 28px;color:#334155;font-size:15px;line-height:1.6;">
        <p style="margin:0 0 14px;">Hello ${g},</p>
        <p style="margin:0 0 14px;">${s} created an account on StudyBudieai, an exam preparation app, and named you as their parent or guardian. They are under 18, so we need your permission to keep their information.</p>
        <div style="text-align:center;margin:26px 0;">
          <a href="${href}" style="display:inline-block;background:#0F172A;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 28px;border-radius:12px;">Review and answer</a>
        </div>
        <p style="margin:0 0 14px;font-size:13px;color:#475569;">If the button does not work, copy this link into your browser:<br><span style="word-break:break-all;">${href}</span></p>
        <p style="margin:0;font-size:13px;color:#475569;">The link works for 30 days. Please do not forward this email. If you do not know this student, open the link and choose &ldquo;I do not agree&rdquo;.</p>
      </div>
      <div style="padding:16px 28px;background:#f8fafc;color:#475569;font-size:12px;text-align:center;">
        Questions? Write to support@studybudieai.com.
      </div>
    </div>
  </div></body></html>`;
  return { subject, html, text };
}

/** Why a guardian_consents row cannot be emailed right now, or null. */
export function sendRefusal(row, now = new Date()) {
  if (row.withdrawn_at) return "withdrawn";
  if (row.verified_at) return "already_verified";
  if (row.verification_send_count >= MAX_SENDS) return "limit";
  if (row.verification_sent_at && now - new Date(row.verification_sent_at) < RESEND_WAIT_MS) return "too_soon";
  return null;
}

/** `db` must be a service-role client: students cannot read the token. */
export async function sendGuardianEmail(db, userId, now = new Date()) {
  const apiKey = process.env.RESEND_API_KEY;
  const base = APP_URL();
  if (!apiKey || !base) return { ok: false, reason: "not_configured" };

  const { data: row, error } = await db
    .from("guardian_consents")
    .select("guardian_name, guardian_email, verification_token, verification_sent_at, verification_send_count, verified_at, withdrawn_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("[guardian-email] could not read the record:", error.message);
    return { ok: false, reason: "failed" };
  }
  if (!row) return { ok: false, reason: "not_found" };
  const refused = sendRefusal(row, now);
  if (refused) return { ok: false, reason: refused };

  // Claim the send before mailing. Matching on the old count means two requests
  // arriving together cannot both win.
  const { data: claimed, error: claimError } = await db
    .from("guardian_consents")
    .update({
      verification_sent_at: now.toISOString(),
      verification_send_count: row.verification_send_count + 1,
    })
    .eq("user_id", userId)
    .eq("verification_send_count", row.verification_send_count)
    .select("user_id");
  if (claimError) {
    console.error("[guardian-email] could not claim the send:", claimError.message);
    return { ok: false, reason: "failed" };
  }
  if (!claimed?.length) return { ok: false, reason: "too_soon" };

  const { data: profile } = await db.from("profiles").select("full_name").eq("id", userId).maybeSingle();
  const content = guardianEmailContent({
    guardianName: row.guardian_name,
    studentName: profile?.full_name,
    link: `${base}/parent-consent?token=${row.verification_token}`,
  });

  let failure = null;
  try {
    // Resend resolves with { error } instead of throwing on API errors.
    const { error: sendError } = await new Resend(apiKey).emails.send({
      from: process.env.RESEND_FROM || "StudyBudieai <support@studybudieai.com>",
      to: row.guardian_email,
      replyTo: "support@studybudieai.com",
      ...content,
    });
    failure = sendError ? sendError.message || sendError.name : null;
  } catch (e) {
    failure = e?.message || String(e);
  }
  if (failure) {
    console.error("[guardian-email] send failed:", failure);
    // Let the student try again at once. The attempt still counts.
    await db
      .from("guardian_consents")
      .update({ verification_sent_at: row.verification_sent_at })
      .eq("user_id", userId);
    return { ok: false, reason: "failed" };
  }
  return { ok: true };
}
