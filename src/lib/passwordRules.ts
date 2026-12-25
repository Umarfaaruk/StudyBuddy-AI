/**
 * Password rule for NEW passwords (signup and Settings → Change password).
 *
 * Never run this on login: people who joined under an older rule must still be
 * able to sign in. The server-side half is Supabase → Authentication →
 * Sign In / Providers → Email; keep its minimum length and character classes
 * equal to the first four rules here.
 */
export const MIN_PASSWORD_LENGTH = 10;

/** Long enough and mixed enough to pass the other rules, but guessed first. */
const COMMON_PARTS = [
  "password", "passw0rd", "qwerty", "12345678", "87654321", "abcdefgh",
  "iloveyou", "welcome123", "admin123", "studybud", "11111111", "00000000",
];

export interface PasswordRule {
  id: string;
  label: string;
  ok: boolean;
}

export function passwordRules(password: string, email = ""): PasswordRule[] {
  const lower = password.toLowerCase();
  const local = email.trim().toLowerCase().split("@")[0];
  const guessable =
    COMMON_PARTS.some((c) => lower.includes(c)) || (local.length >= 4 && lower.includes(local));
  return [
    { id: "length", label: `At least ${MIN_PASSWORD_LENGTH} characters`, ok: password.length >= MIN_PASSWORD_LENGTH },
    { id: "lower", label: "A small letter (a-z)", ok: /[a-z]/.test(password) },
    { id: "upper", label: "A capital letter (A-Z)", ok: /[A-Z]/.test(password) },
    { id: "digit", label: "A number (0-9)", ok: /[0-9]/.test(password) },
    { id: "guessable", label: "Not a common password or your email name", ok: password.length > 0 && !guessable },
  ];
}

/** The first unmet rule as a sentence, or null when the password is fine. */
export function passwordIssue(password: string, email = ""): string | null {
  const failed = passwordRules(password, email).find((r) => !r.ok);
  if (!failed) return null;
  return failed.id === "guessable"
    ? "That password is too easy to guess. Avoid common passwords and your email name."
    : `Your password needs: ${failed.label.charAt(0).toLowerCase()}${failed.label.slice(1)}.`;
}
