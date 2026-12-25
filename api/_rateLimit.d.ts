export function allowForUser(req: any, res: any, bucket: "ai" | "youtube" | "library"): Promise<boolean>;
export function allowForIp(req: any, name: string, maxPerMinute: number): boolean;
