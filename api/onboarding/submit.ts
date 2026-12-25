/**
 * POST /api/onboarding/submit
 * ===========================
 * Validates an onboarding submission against the schema for its declared flow
 * and persists it.
 *
 * The server re-validates rather than trusting the client's own check. Client
 * validation exists to give fast feedback; it is not a security boundary, since
 * anyone can POST here directly.
 *
 * Requires authentication and takes the user id from the VERIFIED TOKEN, never
 * from the body — accepting a user id from the payload would let any caller
 * overwrite another student's profile.
 */
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { requireAuth } from "../_verifyToken.js";
import { validateSubmission, FLOW_TYPES } from "../_onboardingSchemas.js";
import { validateConsentBlock, sameInbox, POLICY_VERSION } from "../_guardianConsent.js";
import { sendGuardianEmail } from "../_guardianEmail.js";

/**
 * Database client for the write.
 *
 * Prefers the service role. Production has run without one (only the VITE_
 * anon key is set), which made EVERY onboarding submit fail with a 500 and
 * left no student with an exam set. Without a service key we act AS THE
 * CALLER instead: anon key + their verified access token, so RLS applies.
 * profiles_self_rw and the user_preferences own_* policies let a student
 * write exactly their own rows, which is all this handler writes for an
 * adult. Only the guardian-consent row (minors) truly needs the service role.
 */
function getDb(req: any): { db: any; privileged: boolean } {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  const opts = { auth: { persistSession: false, autoRefreshToken: false } };
  if (url && serviceKey) return { db: createClient(url, serviceKey, opts), privileged: true };

  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (!url || !anonKey || !authHeader) {
    throw new Error("Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY)");
  }
  return {
    db: createClient(url, anonKey, { ...opts, global: { headers: { Authorization: authHeader } } }),
    privileged: false,
  };
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const caller = await requireAuth(req, res);
  if (!caller) return;
  if (caller.unverified) {
    // Fails CLOSED: this writes durable profile data, so unlike the AI proxy it
    // must not serve a caller it cannot identify.
    return res.status(503).json({
      error: "Onboarding is unavailable: the server is missing Supabase credentials.",
    });
  }

  let body: any = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { return res.status(400).json({ error: "Invalid JSON body" }); }
  }

  const flowType: string = body?.flowType;
  const answers: Record<string, unknown> = body?.answers ?? {};
  const examTrackId: string | null = body?.examTrackId ?? null;
  const targetExamDate: string | null = body?.targetExamDate ?? null;
  const dateOfBirth: string | null = body?.dateOfBirth ?? null;
  const guardian = body?.guardian ?? null;

  if (!flowType) {
    return res.status(400).json({ error: "flowType is required", validTypes: FLOW_TYPES });
  }

  // Age and guardian consent are checked BEFORE the flow answers, and the
  // server recomputes whether the user is a minor from the submitted date of
  // birth rather than trusting a flag. A student who edits the client bundle to
  // hide the guardian fields changes what they see, not what is accepted.
  //
  // Fails closed on a missing or unparseable date of birth: isMinor() treats
  // "unknown age" as a child, so omitting the field cannot bypass the check.
  const consent = validateConsentBlock({ dateOfBirth, guardian });
  if (!consent.ok) {
    return res.status(422).json({
      error: "Age or guardian details are missing or invalid.",
      issues: consent.issues,
    });
  }

  if (consent.data?.guardian && sameInbox(consent.data.guardian.guardianEmail, caller.email)) {
    return res.status(422).json({
      error: "Enter your parent or guardian's own email, not yours.",
      issues: [{ path: "guardian.guardianEmail", message: "Enter your parent or guardian's own email, not yours." }],
    });
  }

  // Validate the flow BEFORE saving, as required: a payload whose declared flow
  // does not match its shape is rejected rather than half-written.
  const result = validateSubmission(flowType, { ...answers, flowType });
  if (!result.ok) {
    return res.status(422).json({
      error: result.error ?? "Validation failed",
      issues: result.issues,
    });
  }

  try {
    const { db, privileged } = getDb(req);
    // A minor's consent row can only be written with the service role (no
    // INSERT policy for students). Refuse up front rather than save half.
    if (consent.data?.minor && consent.data.guardian && !privileged) {
      return res.status(503).json({
        error: "We can't record guardian consent right now. Please try again later.",
      });
    }

    // Submitting again must not undo what the guardian record already says, for
    // example by sending an adult date of birth after a guardian declined.
    const { data: existing, error: existingError } = await db
      .from("guardian_consents")
      .select("guardian_email, student_date_of_birth, verified_at, withdrawn_at")
      .eq("user_id", caller.uid)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing?.withdrawn_at) {
      return res.status(403).json({ error: "Your parent or guardian did not give permission for this account." });
    }
    if (existing && existing.student_date_of_birth !== consent.data?.dateOfBirth) {
      return res.status(409).json({
        error: "This date of birth is different from the one you gave before. Email support@studybudieai.com to correct it.",
      });
    }

    const validated = result.data as Record<string, unknown>;

    // Answers live in user_preferences.onboarding_payload as JSONB rather than
    // one column per question: the whole point of a flow registry is that a new
    // flow needs no migration, and a column-per-question model would defeat it.
    const { error } = await db
      .from("user_preferences")
      .upsert({
        user_id: caller.uid,
        onboarding_flow_type: flowType.toUpperCase(),
        exam_track_id_at_onboarding: examTrackId,
        onboarding_payload: validated,
        onboarding_version: 4,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });
    if (error) throw error;

    // Mark onboarding complete only after the answers are safely stored, so a
    // failed write never leaves a student flagged as onboarded with no data.
    //
    // exam_track_id is written HERE and not left to a later screen: the
    // diagnostic, exam countdown, RAG grounding and mock tests all key off it,
    // and a student who finishes onboarding without one lands on a dashboard
    // where every exam feature reports "pick your exam".
    const profileUpdate: Record<string, unknown> = {
      onboarding_completed: true,
      updated_at: new Date().toISOString(),
    };
    if (examTrackId) profileUpdate.exam_track_id = examTrackId;
    // Empty string would fail the date column; null is the "not known yet" value.
    if (targetExamDate) profileUpdate.target_exam_date = targetExamDate;
    if (consent.data?.dateOfBirth) profileUpdate.date_of_birth = consent.data.dateOfBirth;

    const { error: profileError } = await db
      .from("profiles")
      .update(profileUpdate)
      .eq("id", caller.uid);
    if (profileError) throw profileError;

    // Record the guardian's consent for a minor.
    //
    // Written LAST and with the service role, because guardian_consents has no
    // INSERT policy for `authenticated` at all — a student cannot forge a
    // consent record for themselves, only receive one written on their behalf
    // here after the server has agreed they need it.
    //
    // verified_at stays NULL: this is the student's DECLARATION. Only the
    // guardian, through the emailed link (api/guardian-consent.ts), sets it.
    if (consent.data?.minor && consent.data.guardian && !existing?.verified_at) {
      const g = consent.data.guardian;
      const { error: consentError } = await db
        .from("guardian_consents")
        .upsert({
          user_id: caller.uid,
          guardian_name: g.guardianName,
          guardian_email: g.guardianEmail,
          guardian_relationship: g.guardianRelationship,
          student_date_of_birth: consent.data.dateOfBirth,
          policy_version: POLICY_VERSION,
          // A link already sent to a different address must stop working.
          ...(existing && !sameInbox(existing.guardian_email, g.guardianEmail)
            ? { verification_token: randomUUID() }
            : {}),
          declared_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }, { onConflict: "user_id" });
      // Hard failure: a minor's record must not be left without its consent row.
      if (consentError) throw consentError;

      // A failed email must not fail onboarding: the app shows a reminder with
      // a "send again" button until the guardian confirms.
      const sent = await sendGuardianEmail(db, caller.uid);
      if (!sent.ok) console.error("[onboarding/submit] guardian email not sent:", sent.reason);
    }

    return res.status(200).json({
      ok: true,
      flowType: flowType.toUpperCase(),
      minor: consent.data?.minor ?? false,
    });
  } catch (err: any) {
    console.error("[onboarding/submit] failed:", err?.message ?? err);
    return res.status(500).json({ error: "Could not save your answers. Please try again." });
  }
}
