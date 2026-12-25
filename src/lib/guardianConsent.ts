/**
 * GUARDIAN CONSENT — CLIENT MIRROR
 * ================================
 * Mirrors the age rules in api/_guardianConsent.js so the onboarding form knows
 * whether to show the guardian fields.
 *
 * THIS IS A UI CONCERN, NOT A SECURITY BOUNDARY. The server recomputes whether
 * the user is a minor from the submitted date of birth and rejects a payload
 * that omits guardian details for a child. Editing this file, or the shipped
 * bundle, changes which fields are DRAWN — never what is accepted or stored.
 *
 * Duplicated only because api/ is plain ESM .js that a .ts module cannot import
 * at runtime. tests/unit/guardianConsent.test.mjs compares the two
 * implementations across a range of dates, so a divergence fails the suite
 * rather than silently showing the wrong form.
 */

/** Must equal MINOR_AGE in api/_guardianConsent.js. */
export const MINOR_AGE = 18;

export type GuardianRelationship = "Mother" | "Father" | "Legal guardian";

export const GUARDIAN_RELATIONSHIPS: GuardianRelationship[] = [
  "Mother",
  "Father",
  "Legal guardian",
];

export interface GuardianDetails {
  guardianName: string;
  guardianEmail: string;
  guardianRelationship: GuardianRelationship | "";
  guardianConsentConfirmed: boolean;
}

export const emptyGuardian = (): GuardianDetails => ({
  guardianName: "",
  guardianEmail: "",
  guardianRelationship: "",
  guardianConsentConfirmed: false,
});

/**
 * Whole years old on a given date.
 *
 * UTC parts, not millisecond division: a ms-based age is wrong across leap
 * years, and reading local time can shift a birthday by a day depending on the
 * device's timezone. Someone turning 18 today is 18, not 17.
 */
export function ageOn(dateOfBirth: string | Date, asOf: string | Date = new Date()): number | null {
  const dob = dateOfBirth instanceof Date ? dateOfBirth : new Date(`${dateOfBirth}T00:00:00Z`);
  const now = asOf instanceof Date ? asOf : new Date(`${asOf}T00:00:00Z`);
  if (Number.isNaN(dob.getTime()) || Number.isNaN(now.getTime())) return null;

  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1;
  return age;
}

/**
 * Whether a guardian's consent is required.
 *
 * Unknown or unparseable age returns true — fail closed, matching the server.
 * Treating "we don't know" as "adult" would let the check be skipped by leaving
 * the field blank.
 */
export function isMinor(
  dateOfBirth: string | Date | null | undefined,
  asOf: string | Date = new Date()
): boolean {
  if (!dateOfBirth) return true;
  const age = ageOn(dateOfBirth, asOf);
  if (age === null) return true;
  return age < MINOR_AGE;
}

/** Obviously-wrong dates, caught before the request is sent. */
export function dateOfBirthIssue(
  dateOfBirth: string | Date | null | undefined,
  asOf: string | Date = new Date()
): string | null {
  if (!dateOfBirth) return "Enter your date of birth.";
  const age = ageOn(dateOfBirth, asOf);
  if (age === null) return "Enter a valid date of birth.";
  if (age < 0) return "Date of birth cannot be in the future.";
  if (age > 120) return "Enter a valid date of birth.";
  return null;
}

/** Whether two addresses reach the same inbox. Mirrors api/_guardianConsent.js. */
export function sameInbox(a: string | null | undefined, b: string | null | undefined): boolean {
  const norm = (value: string) => {
    const [local = "", domain = ""] = value.trim().toLowerCase().split("@");
    const gmail = domain === "gmail.com" || domain === "googlemail.com";
    const base = local.split("+")[0];
    return `${gmail ? base.replace(/\./g, "") : base}@${gmail ? "gmail.com" : domain}`;
  };
  return !!a && !!b && norm(a) === norm(b);
}

/**
 * Days a student may use the app while the guardian has not confirmed yet.
 * 0 locks the app until they confirm; null never locks, only reminds.
 */
export const CONSENT_GRACE_DAYS: number | null = 7;

/** The columns of guardian_consents a student may read (migration 0026). */
export interface ConsentRecord {
  guardian_email: string;
  student_date_of_birth: string;
  verification_sent_at: string | null;
  verified_at: string | null;
  withdrawn_at: string | null;
  created_at: string;
}

export type ConsentState =
  | { status: "ok" }
  | { status: "pending"; daysLeft: number | null }
  | { status: "overdue" }
  | { status: "declined" };

export function consentState(
  row: ConsentRecord | null | undefined,
  now: Date = new Date(),
  graceDays: number | null = CONSENT_GRACE_DAYS
): ConsentState {
  if (!row) return { status: "ok" };
  if (row.withdrawn_at) return { status: "declined" };
  // Once the student turns 18 their own agreement is enough.
  if (row.verified_at || !isMinor(row.student_date_of_birth, now)) return { status: "ok" };
  if (graceDays === null) return { status: "pending", daysLeft: null };
  const msLeft = new Date(row.created_at).getTime() + graceDays * 86_400_000 - now.getTime();
  return msLeft > 0
    ? { status: "pending", daysLeft: Math.ceil(msLeft / 86_400_000) }
    : { status: "overdue" };
}

/** Field-level problems with the guardian block, keyed for inline display. */
export function guardianIssues(g: GuardianDetails, studentEmail?: string | null): Record<string, string> {
  const issues: Record<string, string> = {};
  if (g.guardianName.trim().length < 2) {
    issues.guardianName = "Enter your parent or guardian's full name.";
  }
  // Deliberately permissive: the server holds the authoritative check, and an
  // over-strict client pattern rejects valid addresses.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.guardianEmail.trim())) {
    issues.guardianEmail = "Enter a valid email address.";
  } else if (sameInbox(g.guardianEmail, studentEmail)) {
    issues.guardianEmail = "Enter your parent or guardian's own email, not yours.";
  }
  if (!g.guardianRelationship) {
    issues.guardianRelationship = "Select the relationship.";
  }
  if (!g.guardianConsentConfirmed) {
    issues.guardianConsentConfirmed =
      "Your parent or guardian must agree before you can continue.";
  }
  return issues;
}

/** Whether the age step is complete enough to move on. */
export function consentStepComplete(
  dateOfBirth: string,
  guardian: GuardianDetails,
  asOf: string | Date = new Date(),
  studentEmail?: string | null
): boolean {
  if (dateOfBirthIssue(dateOfBirth, asOf)) return false;
  if (!isMinor(dateOfBirth, asOf)) return true;
  return Object.keys(guardianIssues(guardian, studentEmail)).length === 0;
}
