import { Crown, Sparkles } from "lucide-react";
import { usePlan, usePlanOptions } from "@/hooks/usePlan";
import { requestUpgrade } from "@/lib/plan";

/**
 * Sidebar plan card: "Pro" for paying students, today's AI usage plus a
 * Go Pro button for free ones. Renders nothing until the plan tables exist
 * and Razorpay is configured, so neither half-deployed state shows a button
 * that leads nowhere.
 */
export default function PlanBadge({ collapsed = false }: { collapsed?: boolean }) {
  const { data, isPro } = usePlan();
  const { data: options } = usePlanOptions();
  if (!data) return null;

  if (isPro) {
    return (
      <div
        className={`flex items-center ${collapsed ? "justify-center" : "gap-2 px-4"} py-2.5 rounded-xl text-sm text-amber-300`}
        title={data.currentPeriodEnd ? `Pro until ${new Date(data.currentPeriodEnd).toLocaleDateString("en-IN")}` : "Pro"}
      >
        <Crown className="h-4 w-4" />
        {!collapsed && <span className="font-semibold">Pro member</span>}
      </div>
    );
  }

  // Payments not set up yet: nothing to upgrade to, so no Go Pro button.
  if (!options?.configured) return null;

  const left = data.aiDailyLimit != null ? Math.max(0, data.aiDailyLimit - data.aiUsedToday) : null;

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => requestUpgrade("manual")}
        title="Go Pro"
        className="w-full flex justify-center py-3 rounded-xl text-amber-300 hover:bg-white/[0.06]"
      >
        <Sparkles className="h-4 w-4" />
      </button>
    );
  }

  return (
    <div className="mx-0 mb-2 p-3 rounded-2xl bg-white/[0.06] border border-white/[0.08] space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white/50">Free plan</span>
        {left != null && <span className="text-white/70">{left} AI left today</span>}
      </div>
      <button
        type="button"
        onClick={() => requestUpgrade("manual")}
        className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-900 text-sm font-semibold py-2 hover:opacity-90 transition-opacity"
      >
        <Sparkles className="h-4 w-4" /> Go Pro
      </button>
    </div>
  );
}
