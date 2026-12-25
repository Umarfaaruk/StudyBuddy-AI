import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

const LINK_SECONDS = 60 * 10;

/**
 * Issue screenshots live in a private bucket, because they can show a
 * student's personal details. The row stores the file path; this turns it into
 * a short-lived link that only the owner or an admin can create.
 */
export function ComplaintScreenshot({ path, children }: {
  path: string;
  children: (url: string) => ReactNode;
}) {
  const { data: url, isLoading, isError } = useQuery({
    queryKey: ["complaint-screenshot", path],
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from("complaints").createSignedUrl(path, LINK_SECONDS);
      if (error) throw error;
      return data.signedUrl;
    },
    // Refetch before the link expires rather than after.
    staleTime: (LINK_SECONDS - 60) * 1000,
    gcTime: (LINK_SECONDS - 60) * 1000,
  });

  if (isLoading) return <p className="text-xs text-muted-foreground">Loading screenshot…</p>;
  if (isError || !url) return <p className="text-xs text-muted-foreground">Screenshot is not available.</p>;
  return <>{children(url)}</>;
}
