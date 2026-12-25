import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { getAuthHeaders } from "@/lib/authHeaders";
import { consentState, type ConsentRecord } from "@/lib/guardianConsent";

/** The signed-in student's guardian consent. No record means none is needed. */
export function useGuardianConsent() {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["guardian-consent", user?.uid],
    queryFn: async (): Promise<ConsentRecord | null> => {
      const { data, error } = await supabase
        .from("guardian_consents")
        .select("guardian_email, student_date_of_birth, verification_sent_at, verified_at, withdrawn_at, created_at")
        .eq("user_id", user!.uid)
        .maybeSingle();
      // A failed read shows nothing rather than locking a student out.
      if (error) throw error;
      return data as ConsentRecord | null;
    },
    enabled: !!user,
    // Picks up the guardian's answer when the student comes back to the tab.
    staleTime: 1000 * 30,
    refetchOnWindowFocus: true,
  });
  return { record: data ?? null, state: consentState(data) };
}

export async function postGuardianConsent<T>(body: Record<string, unknown>, signedIn = false): Promise<T> {
  const res = await fetch("/api/guardian-consent", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(signedIn ? await getAuthHeaders() : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Something went wrong. Please try again.");
  return data as T;
}
