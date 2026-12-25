/**
 * Password reset links.
 *
 * The emailed link signs the person in and returns here with `type=recovery`
 * in the URL hash. supabase-js reads and clears that hash as soon as its client
 * is created, so it is captured when this module loads: supabase.ts imports it
 * first for that reason. sessionStorage carries it over a page refresh, because
 * the link itself works only once.
 */
const KEY = "password-recovery";
export const RESET_PATH = "/reset-password";

/** This page load came from a reset link, whichever page it landed on. */
export const openedFromResetLink =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery";

if (openedFromResetLink) {
  try { sessionStorage.setItem(KEY, "1"); } catch { /* storage blocked: still works until a refresh */ }
}

export function isRecovering(): boolean {
  try { return openedFromResetLink || sessionStorage.getItem(KEY) === "1"; } catch { return openedFromResetLink; }
}

export function finishRecovery(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* nothing stored */ }
}
