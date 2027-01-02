export const BANNED: string;
export function syncLoginBan(
  db: any, uid: string, applied?: boolean | null
): Promise<{ blocked: boolean; guardianRefused: boolean }>;
