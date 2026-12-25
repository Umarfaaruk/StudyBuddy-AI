export type SendResult =
  | { ok: true }
  | { ok: false; reason: "not_found" | "already_verified" | "withdrawn" | "too_soon" | "limit" | "not_configured" | "failed" };

export declare const RESEND_WAIT_MS: number;
export declare const MAX_SENDS: number;
export declare const LINK_VALID_MS: number;

export declare function safeName(value: unknown, fallback: string): string;
export declare function guardianEmailContent(input: {
  guardianName: string;
  studentName: string;
  link: string;
}): { subject: string; html: string; text: string };
export declare function sendGuardianEmail(db: any, userId: string, now?: Date): Promise<SendResult>;
