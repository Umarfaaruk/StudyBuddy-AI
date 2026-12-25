import { supabase } from "@/lib/supabase";
import type { XpSource } from "@/lib/xpRules";

/**
 * Award XP to the signed-in student. This is the only way XP is written: the
 * database refuses direct writes to xp_logs and profiles.total_xp.
 *
 * Returns the XP actually added, which is less than `amount` (possibly 0) once
 * the daily limit for `source` is reached. Throws when the call fails.
 */
export async function addXp(amount: number, source: XpSource): Promise<number> {
  const { data, error } = await supabase.rpc("add_xp", { p_amount: amount, p_source: source });
  if (error) throw error;
  // add_xp() returned nothing before migration 0025.
  return typeof data === "number" ? data : amount;
}
