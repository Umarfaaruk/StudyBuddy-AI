/**
 * POST /api/guardian-consent
 * ==========================
 *   { action: "lookup" | "approve" | "decline", token }  guardian, no account:
 *       the token from their email is the credential.
 *   { action: "resend", guardianEmail? }                 signed-in student.
 *
 * Everything is POST, and the emailed link only opens a page. Mail scanners
 * follow links on their own, and a GET that approved would let one consent.
 *
 * Declining bans the student's login in Supabase Auth, so it holds on the
 * server and not just in the app's screens: a session already open ends when
 * its access token expires, within the hour. Approving lifts it.
 */
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireAuth } from "./_verifyToken.js";
import { allowForIp } from "./_rateLimit.js";
import { syncLoginBan, BANNED } from "./_loginBan.js";
import { sameInbox, POLICY_VERSION } from "./_guardianConsent.js";
import { sendGuardianEmail, sendRefusal, safeName, LINK_VALID_MS } from "./_guardianEmail.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RESEND_ERRORS: Record<string, [number, string]> = {
  not_found: [404, "There is no parent or guardian on this account."],
  already_verified: [409, "Your parent or guardian has already confirmed."],
  withdrawn: [403, "Your parent or guardian did not give permission for this account."],
  too_soon: [429, "We just sent an email. Wait two minutes before sending another."],
  limit: [429, "We have sent as many emails as we can. Write to support@studybudieai.com and we will help."],
  not_configured: [503, "Email is not available right now. Please try again later."],
  failed: [502, "We could not send the email. Please check the address and try again."],
};

function getDb() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!allowForIp(req, "guardian-consent", 20)) {
    return res.status(429).json({ error: "Too many requests. Please wait a minute and try again." });
  }

  let body: any = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { return res.status(400).json({ error: "Invalid JSON body" }); }
  }
  const db = getDb();
  if (!db) return res.status(503).json({ error: "This is not available right now. Please try again later." });

  try {
    switch (body?.action) {
      case "resend":
        return await resend(req, res, db, body);
      case "lookup":
      case "approve":
      case "decline":
        return await answer(res, db, body.action, body.token);
      default:
        return res.status(400).json({ error: "Unknown action" });
    }
  } catch (err: any) {
    console.error("[guardian-consent] failed:", err?.message ?? err);
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}

async function answer(res: any, db: any, action: "lookup" | "approve" | "decline", token: unknown) {
  const invalid = () =>
    res.status(404).json({ error: "This link is not valid or has expired. Ask the student to send a new one from the app." });
  if (typeof token !== "string" || !UUID.test(token)) return invalid();

  const { data: row, error } = await db
    .from("guardian_consents")
    .select("user_id, guardian_name, guardian_relationship, verification_sent_at, verified_at, withdrawn_at")
    .eq("verification_token", token)
    .maybeSingle();
  if (error) throw error;
  if (!row?.verification_sent_at) return invalid();
  if (Date.now() - new Date(row.verification_sent_at).getTime() > LINK_VALID_MS) return invalid();

  let status = row.withdrawn_at ? "declined" : row.verified_at ? "approved" : "pending";

  if (action !== "lookup") {
    const now = new Date().toISOString();
    const approve = action === "approve";
    // The login change goes first. If it fails nothing is recorded, and the
    // guardian sees an error and can press the button again.
    let liftBan = false;
    if (approve && row.withdrawn_at) {
      // An admin's suspension bans the same login. Agreeing must not undo it.
      const { data: account, error: accountError } = await db
        .from("profiles").select("is_active").eq("id", row.user_id).maybeSingle();
      if (accountError) throw accountError;
      liftBan = account?.is_active !== false;
    }
    if (!approve || liftBan) {
      const { error: banError } = await db.auth.admin.updateUserById(row.user_id, {
        ban_duration: approve ? "none" : BANNED,
      });
      if (banError) throw banError;
    }
    const { data: saved, error: saveError } = await db
      .from("guardian_consents")
      .update(
        approve
          ? { verified_at: now, verification_method: "email_link", policy_version: POLICY_VERSION, withdrawn_at: null, updated_at: now }
          : { withdrawn_at: now, updated_at: now }
      )
      .eq("verification_token", token)
      .select("user_id");
    // null: when approving leaves the login alone, set it from what is stored.
    await syncLoginBan(db, row.user_id, approve ? (liftBan ? false : null) : true);
    if (saveError) throw saveError;
    if (!saved?.length) return invalid();
    status = approve ? "approved" : "declined";
  }

  const { data: profile } = await db.from("profiles").select("full_name").eq("id", row.user_id).maybeSingle();
  return res.status(200).json({
    status,
    studentName: safeName(profile?.full_name, "the student"),
    guardianName: safeName(row.guardian_name, "Parent or guardian"),
    relationship: row.guardian_relationship,
  });
}

async function resend(req: any, res: any, db: any, body: any) {
  const caller = await requireAuth(req, res);
  if (!caller) return;
  if (caller.unverified) return res.status(503).json({ error: "This is not available right now." });

  if (body.guardianEmail != null) {
    const parsed = z.string().trim().email().max(200).safeParse(body.guardianEmail);
    if (!parsed.success) return res.status(422).json({ error: "Enter a valid email address." });
    if (sameInbox(parsed.data, caller.email)) {
      return res.status(422).json({ error: "Enter your parent or guardian's own email, not yours." });
    }
    // A corrected address gets a fresh token, so the link sent to the old one
    // stops working. Only while nobody has answered yet.
    const { data: row, error } = await db
      .from("guardian_consents")
      .select("guardian_email, verification_sent_at, verification_send_count, verified_at, withdrawn_at")
      .eq("user_id", caller.uid).maybeSingle();
    if (error) throw error;
    if (row && row.guardian_email.toLowerCase() !== parsed.data.toLowerCase()) {
      // Changing the address kills the old link, so only when a new one can go out.
      const refused = sendRefusal(row);
      if (refused) {
        const [code, message] = RESEND_ERRORS[refused];
        return res.status(code).json({ error: message });
      }
      const { error: updateError } = await db
        .from("guardian_consents")
        .update({ guardian_email: parsed.data, verification_token: randomUUID(), updated_at: new Date().toISOString() })
        .eq("user_id", caller.uid)
        .is("verified_at", null)
        .is("withdrawn_at", null);
      if (updateError) throw updateError;
    }
  }

  const sent = await sendGuardianEmail(db, caller.uid);
  if (sent.ok) return res.status(200).json({ ok: true });
  const [code, message] = RESEND_ERRORS[sent.reason];
  return res.status(code).json({ error: message });
}
