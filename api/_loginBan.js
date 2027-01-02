/**
 * One login, two reasons to block it: an admin's suspension
 * (profiles.is_active = false) and a guardian's refusal
 * (guardian_consents.withdrawn_at). Each handler changes the ban and then saves
 * its own reason. This sets the ban to what is actually stored, so a failed
 * save or the other handler running at the same moment cannot leave it wrong.
 *
 * `applied` is the ban the caller already set (true = blocked), or null if it
 * left the login alone.
 */
export const BANNED = "876000h";

export async function syncLoginBan(db, uid, applied = null) {
  const [profile, consent] = await Promise.all([
    db.from("profiles").select("is_active").eq("id", uid).maybeSingle(),
    db.from("guardian_consents").select("withdrawn_at").eq("user_id", uid).maybeSingle(),
  ]);
  if (profile.error) throw profile.error;
  if (consent.error) throw consent.error;
  const guardianRefused = !!consent.data?.withdrawn_at;
  const blocked = profile.data?.is_active === false || guardianRefused;
  if (blocked !== applied) {
    const { error } = await db.auth.admin.updateUserById(uid, { ban_duration: blocked ? BANNED : "none" });
    if (error) throw error;
  }
  return { blocked, guardianRefused };
}
