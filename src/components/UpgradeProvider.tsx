import { useEffect, useState } from "react";
import MinimalPaymentModal from "@/components/ui/minimal-payment-modal";
import { onUpgradeRequested, type UpgradeReason } from "@/lib/plan";
import { useAuth } from "@/contexts/AuthContext";
import { usePlan, usePlanOptions } from "@/hooks/usePlan";

/**
 * Renders the upgrade modal once for the whole app. Anything can open it with
 * requestUpgrade(reason): the AI service does on a 402 from /api/groq, mock
 * tests do when the database refuses a second free attempt.
 */
export default function UpgradeProvider() {
  const { user } = useAuth();
  const { refresh } = usePlan();
  const { data: options } = usePlanOptions();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<UpgradeReason>("manual");

  useEffect(
    () =>
      onUpgradeRequested((r) => {
        setReason(r);
        setOpen(true);
      }),
    []
  );

  // AI usage changes on every request; refresh the badge when the modal opens.
  useEffect(() => {
    if (open) void refresh();
  }, [open, refresh]);

  // No Razorpay keys yet: there is nothing to sell, so never open the modal.
  if (!user || !options?.configured) return null;

  return (
    <MinimalPaymentModal
      open={open}
      onOpenChange={setOpen}
      reason={reason}
      plans={options?.plans}
      prefill={{ name: user?.displayName ?? undefined, email: user?.email ?? undefined }}
      onSuccess={() => void refresh()}
    />
  );
}
