import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchMyPlan, fetchPlanOptions } from "@/lib/plan";

/** Current plan + today's usage. `data` is null when plans aren't deployed. */
export function usePlan() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["my-plan", user?.uid],
    queryFn: fetchMyPlan,
    enabled: !!user,
    staleTime: 60_000,
  });
  const refresh = useCallback(
    () => qc.invalidateQueries({ queryKey: ["my-plan"] }),
    [qc]
  );
  return { ...query, isPro: query.data?.plan === "pro", refresh };
}

/** Live prices from the server (falls back to defaults). */
export function usePlanOptions() {
  return useQuery({
    queryKey: ["plan-options"],
    queryFn: fetchPlanOptions,
    staleTime: 5 * 60_000,
  });
}
