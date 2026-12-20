/**
 * MINIMAL PAYMENT MODAL — upgrade / plan confirm
 * ================================================
 * Adapted from the MinimalPaymentModal design. The original collected card
 * number, expiry and CVC in our own form; that is deliberately gone. Taking
 * raw card data ourselves would put the app in PCI-DSS scope and is not how
 * Indian students pay anyway. Instead the student picks a plan here and
 * "Pay" opens Razorpay's hosted Checkout (UPI, cards, netbanking, wallets),
 * which handles the payment details itself.
 *
 * The coupon field was also dropped: there is no coupon backend yet, and a
 * field that silently does nothing reads as a broken discount.
 *
 * Controlled (open/onOpenChange) so it can be opened from anywhere through
 * requestUpgrade(); pass `trigger` to use it as a self-contained button too.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Check, Crown, Loader2, ShieldCheck, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  DEFAULT_PLAN_OPTIONS,
  FREE_AI_PER_DAY,
  formatRupees,
  startCheckout,
  type PlanCode,
  type PlanOption,
  type UpgradeReason,
} from "@/lib/plan";

const PRO_BENEFITS = [
  "Unlimited AI Tutor and Ask Doubt",
  "Unlimited AI flashcards, summaries and study planner",
  "Every full-length mock test",
];

const REASON_COPY: Record<UpgradeReason, string> = {
  ai_limit: `You've used all ${FREE_AI_PER_DAY} free AI requests for today. Go Pro for unlimited help, or come back tomorrow.`,
  mock_limit: "Your free mock test for this month is used. Go Pro to take every mock test.",
  manual: "Unlock unlimited AI help and every mock test.",
};

export interface MinimalPaymentModalProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  reason?: UpgradeReason;
  plans?: PlanOption[];
  defaultPlan?: PlanCode;
  prefill?: { name?: string; email?: string };
  /** Called after the server has verified the payment and granted Pro. */
  onSuccess?: (currentPeriodEnd: string | null) => void;
  /** Optional trigger element (uncontrolled usage). */
  trigger?: ReactNode;
}

export default function MinimalPaymentModal({
  open,
  onOpenChange,
  reason = "manual",
  plans = DEFAULT_PLAN_OPTIONS,
  defaultPlan = "pro_yearly",
  prefill,
  onSuccess,
  trigger,
}: MinimalPaymentModalProps) {
  const [selected, setSelected] = useState<PlanCode>(defaultPlan);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (open) setSelected(defaultPlan);
  }, [open, defaultPlan]);

  const monthly = plans.find((p) => p.code === "pro_monthly");
  const chosen = plans.find((p) => p.code === selected) ?? plans[0];

  const pay = async () => {
    if (!chosen) return;
    setPaying(true);
    try {
      const result = await startCheckout(chosen.code, prefill);
      if (result.status === "success") {
        toast.success("Welcome to Pro! 🎉", {
          description: result.currentPeriodEnd
            ? `Active until ${new Date(result.currentPeriodEnd).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}.`
            : undefined,
        });
        onSuccess?.(result.currentPeriodEnd);
        onOpenChange?.(false);
      }
    } catch (e) {
      toast.error((e as Error).message || "Payment could not be started. Please try again.");
    } finally {
      setPaying(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}

      <DialogContent className="sm:max-w-md !rounded-2xl p-6 space-y-6">
        {/* Header */}
        <DialogHeader className="text-center sm:text-center items-center">
          <div className="h-12 w-12 rounded-2xl bg-primary/10 flex items-center justify-center mb-1">
            <Crown className="h-6 w-6 text-primary" />
          </div>
          <DialogTitle>Upgrade to StudyBudieai Pro</DialogTitle>
          <DialogDescription>{REASON_COPY[reason]}</DialogDescription>
        </DialogHeader>

        {/* Plan choice */}
        <div role="radiogroup" aria-label="Choose a plan" className="space-y-3">
          {plans.map((p) => {
            const active = p.code === selected;
            const yearlyPlan = p.periodDays >= 365;
            const perMonth = yearlyPlan ? Math.round(p.amountPaise / 12) : p.amountPaise;
            // Same formula as the pricing page, so both show the same number.
            const saving =
              monthly && yearlyPlan
                ? Math.round(100 - (p.amountPaise / (monthly.amountPaise * 12)) * 100)
                : 0;
            return (
              <button
                key={p.code}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setSelected(p.code)}
                className={cn(
                  "w-full flex items-center justify-between rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  active ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-primary/40"
                )}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "h-4 w-4 rounded-full border flex items-center justify-center",
                      active ? "border-primary" : "border-muted-foreground/40"
                    )}
                  >
                    {active && <span className="h-2 w-2 rounded-full bg-primary" />}
                  </span>
                  <div>
                    <span className="font-semibold text-sm">{p.label}</span>
                    <p className="text-xs text-muted-foreground">
                      {yearlyPlan ? `${formatRupees(perMonth)}/month, billed yearly` : "Billed every 30 days"}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-bold">{formatRupees(p.amountPaise)}</p>
                  {saving > 0 && (
                    <span className="text-[11px] font-medium text-emerald-600">Save {saving}%</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Benefits */}
        <ul className="space-y-2 text-sm">
          {PRO_BENEFITS.map((b) => (
            <li key={b} className="flex items-center gap-2">
              <Check className="h-4 w-4 text-primary shrink-0" />
              {b}
            </li>
          ))}
        </ul>

        <Button type="button" className="w-full mt-2" onClick={pay} disabled={paying || !chosen}>
          {paying ? (
            <>
              <Loader2 className="animate-spin" /> Opening secure checkout…
            </>
          ) : (
            <>
              <Smartphone /> Pay {chosen ? formatRupees(chosen.amountPaise) : ""} with UPI / Card
            </>
          )}
        </Button>

        <p className="text-muted-foreground text-center text-xs flex items-center justify-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5" />
          Secured by Razorpay. One-time payment, no auto-renew.
        </p>
      </DialogContent>
    </Dialog>
  );
}
