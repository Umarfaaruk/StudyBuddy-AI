import { createClient } from "@supabase/supabase-js";
import { syncLoginBan, BANNED } from "./_loginBan.js";

/**
 * ADMIN DELETE USER — complete account erasure (Supabase)
 * =======================================================
 * Deletes the user's Supabase Auth account. Because every user-owned table
 * references auth.users(id) with ON DELETE CASCADE, that single delete also
 * removes all of their rows (profiles, xp_logs, sessions, quizzes, materials,
 * doubts, social graph, etc.) in one transaction — no manual per-table cleanup.
 *
 * Then it best-effort removes the user's avatar and issue screenshots from
 * Storage.
 *
 * Also suspends and reactivates an account ({ action: "suspend" | "activate" }).
 * It lives here because Vercel's Hobby plan allows 12 functions and api/ has 12.
 * Suspending bans the login in Supabase Auth, so it holds on the server; a
 * session already open ends when its access token expires, within the hour.
 *
 * Requires SUPABASE_URL plus the service-role secret, which bypasses RLS and
 * can manage auth users. That secret is named SUPABASE_SERVICE_ROLE_KEY when
 * set by hand and SUPABASE_SECRET_KEY when injected by the Vercel↔Supabase
 * integration; either is accepted.
 */

function getClient() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY)"
    );
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const { uid, adminToken, action = "delete" } = body ?? {};

    if (!uid || typeof uid !== "string") {
      return res.status(400).json({ error: "Missing or invalid 'uid' field" });
    }
    if (!adminToken || typeof adminToken !== "string") {
      return res.status(400).json({ error: "Missing admin authentication token" });
    }

    if (!["delete", "suspend", "activate"].includes(action)) {
      return res.status(400).json({ error: "Unknown action" });
    }

    const sb = getClient();

    // ── Verify the caller is a signed-in admin ────────────────
    const { data: callerData, error: callerErr } = await sb.auth.getUser(adminToken);
    if (callerErr || !callerData?.user) {
      return res.status(401).json({ error: "Unauthorized: invalid admin token" });
    }
    const callerUid = callerData.user.id;

    const { data: callerProfile } = await sb
      .from("profiles")
      .select("role")
      .eq("id", callerUid)
      .maybeSingle();

    if (callerProfile?.role !== "admin") {
      return res.status(403).json({ error: "Forbidden: caller is not an admin" });
    }
    if (uid === callerUid) {
      return res.status(400).json({ error: "You cannot do this to your own account" });
    }

    if (action !== "delete") {
      const active = action === "activate";
      // A guardian's refusal bans the same login. Reactivating must not undo it.
      const { data: consent, error: consentErr } = await sb
        .from("guardian_consents").select("withdrawn_at").eq("user_id", uid).maybeSingle();
      if (consentErr) throw consentErr;
      const blocked = !active || !!consent?.withdrawn_at;
      if (!active || !blocked) {
        const { error: banErr } = await sb.auth.admin.updateUserById(uid, {
          ban_duration: active ? "none" : BANNED,
        });
        if (banErr) throw banErr;
      }
      const { error: saveErr } = await sb.from("profiles").update({ is_active: active }).eq("id", uid);
      // Also after a failed save: the ban then goes back to match what is stored.
      const { guardianRefused } = await syncLoginBan(sb, uid, blocked);
      if (saveErr) throw saveErr;
      return res.status(200).json({ success: true, guardianRefused });
    }

    const failures: string[] = [];

    // ── Delete the Auth account → cascades to every user-owned table ──
    const { error: delErr } = await sb.auth.admin.deleteUser(uid);
    // Already gone (e.g. a second click): fine, but tell the panel so it can say so.
    const alreadyDeleted = !!delErr && /not found/i.test(delErr.message);
    if (delErr && !alreadyDeleted) {
      // Detail to the server log, not to the caller — see the catch below.
      console.error("[admin-delete-user] deleteUser failed:", delErr);
      return res.status(500).json({ error: "Could not delete that user. Please try again." });
    }

    // ── Best-effort Storage cleanup ───────────────────────────
    // storage-js returns { error } rather than throwing, so check it.
    for (const bucket of ["avatars", "complaints"]) {
      const { data: files, error: listErr } = await sb.storage.from(bucket).list(uid, { limit: 1000 });
      if (listErr) { failures.push(`storage ${bucket}: ${listErr.message}`); continue; }
      if (!files?.length) continue;
      const { error: rmErr } = await sb.storage.from(bucket).remove(files.map((f) => `${uid}/${f.name}`));
      if (rmErr) failures.push(`storage ${bucket}: ${rmErr.message}`);
    }

    console.log(`[admin-delete-user] uid=${uid} deleted by admin=${callerUid} (cascade) failures=${failures.length}`);

    return res.status(200).json({
      success: true,
      alreadyDeleted,
      failures,
    });
  } catch (error: any) {
    // Log the real reason, return a generic one.
    //
    // src/lib/userFacingErrors.ts states the rule for this project: "Never
    // expose raw upstream provider errors, env var names, or stack traces."
    // This handler was breaking it — getClient() throws a message that names
    // SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_SECRET_KEY, so a
    // misconfigured deployment handed that list of env var names straight to
    // the caller. Useful reconnaissance, and needless.
    console.error("[admin-delete-user] Error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
}
