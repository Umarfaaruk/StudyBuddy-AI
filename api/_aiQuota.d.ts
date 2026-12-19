export interface AiQuotaResult {
  allowed: boolean;
  used: number;
  daily_limit: number | null;
  is_pro: boolean;
}
export function consumeAiRequest(req: any): Promise<AiQuotaResult | null>;
export function refundAiRequest(req: any): Promise<void>;
