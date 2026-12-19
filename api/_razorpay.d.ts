export interface Plan {
  code: "pro_monthly" | "pro_yearly";
  label: string;
  amountPaise: number;
  periodDays: number;
}
export const PLANS: Readonly<Record<Plan["code"], Readonly<Plan>>>;
export function getPlan(code: unknown): Readonly<Plan> | null;
export function verifyCheckoutSignature(args: {
  orderId?: string; paymentId?: string; signature?: string; keySecret?: string;
}): boolean;
export function verifyWebhookSignature(args: {
  rawBody?: string | Buffer; signature?: string; webhookSecret?: string;
}): boolean;
export function extendPeriod(currentEnd: string | Date | null | undefined, periodDays: number, now?: Date): Date;
export function parseWebhookEvent(event: any):
  | { kind: "paid" | "failed"; orderId: string; paymentId: string | null; amountPaise: number }
  | null;
