import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Check, Crown, Minus, Sparkles } from "lucide-react";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { usePlan, usePlanOptions } from "@/hooks/usePlan";
import {
  DEFAULT_PLAN_OPTIONS,
  FREE_AI_PER_DAY,
  FREE_MOCKS_PER_MONTH,
  formatRupees,
  requestUpgrade,
} from "@/lib/plan";

const COMPARISON: { feature: string; free: string | boolean; pro: string | boolean }[] = [
  { feature: "AI Tutor & Ask Doubt", free: `${FREE_AI_PER_DAY} requests / day`, pro: "Unlimited" },
  { feature: "Full-length mock tests", free: `${FREE_MOCKS_PER_MONTH} per month`, pro: "Unlimited" },
  { feature: "Diagnostic test & weak-chapter report", free: true, pro: true },
  { feature: "Practice arena, lessons, flashcards", free: true, pro: true },
  { feature: "Streaks, XP & leaderboards", free: true, pro: true },
  { feature: "AI flashcards, summaries & study planner", free: "Counts toward daily limit", pro: "Unlimited" },
];

const FAQ = [
  {
    q: "How do I pay?",
    a: "Through Razorpay: UPI (GPay, PhonePe, Paytm), debit/credit cards, netbanking or wallets. Your payment details go to Razorpay directly; StudyBudieai never sees them.",
  },
  {
    q: "Will I be charged automatically every month?",
    a: "No. Pro is a one-time pass for 30 days or 1 year. When it ends you drop back to Free, and you can renew whenever you like.",
  },
  {
    q: "What happens if I renew early?",
    a: "The new days are added on top of the time you have left, so you never lose anything.",
  },
  {
    q: "When does the free AI limit reset?",
    a: "Every night at midnight, India time.",
  },
];

function Cell({ value }: { value: string | boolean }) {
  if (value === true) return <Check className="h-4 w-4 text-primary mx-auto" />;
  if (value === false) return <Minus className="h-4 w-4 text-muted-foreground/50 mx-auto" />;
  return <span className="text-sm">{value}</span>;
}

const Pricing = () => {
  const { user } = useAuth();
  const { isPro, data: myPlan } = usePlan();
  const { data: options } = usePlanOptions();
  const plans = options?.plans ?? DEFAULT_PLAN_OPTIONS;
  const paymentsReady = options?.configured ?? false;
  const monthly = plans.find((p) => p.code === "pro_monthly");
  const yearly = plans.find((p) => p.code === "pro_yearly");

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = "Pricing | StudyBudieai";
  }, []);

  const proCta = (label: string) =>
    !paymentsReady ? (
      <Button className="w-full" disabled>
        Coming soon
      </Button>
    ) : user ? (
      isPro ? (
        <Button className="w-full" variant="outline" onClick={() => requestUpgrade("manual")}>
          Extend Pro
        </Button>
      ) : (
        <Button className="w-full" onClick={() => requestUpgrade("manual")}>
          <Sparkles /> {label}
        </Button>
      )
    ) : (
      <Button className="w-full" asChild>
        <Link to="/signup">Sign up to go Pro</Link>
      </Button>
    );

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <Navbar onDark={false} />

      <main className="flex-grow pt-32 pb-24">
        <div className="container max-w-6xl mx-auto px-6">
          <div className="text-center mb-14">
            <h1 className="text-4xl md:text-6xl font-bold mb-5 tracking-tight">
              Start free. <span className="text-primary">Go Pro</span> when you're ready.
            </h1>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              Every student gets the diagnostic, practice and daily AI help for free.
              Pro removes the limits for less than a samosa a day.
            </p>
            {isPro && myPlan?.currentPeriodEnd && (
              <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-amber-100 text-amber-800 px-4 py-1.5 text-sm font-medium">
                <Crown className="h-4 w-4" /> You're Pro until{" "}
                {new Date(myPlan.currentPeriodEnd).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
              </p>
            )}
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {/* Free */}
            <div className="bg-card border border-border rounded-3xl p-8 flex flex-col">
              <h2 className="text-xl font-bold">Free</h2>
              <p className="text-muted-foreground text-sm mt-1">To get started</p>
              <p className="text-4xl font-bold mt-6">₹0</p>
              <p className="text-sm text-muted-foreground">forever</p>
              <ul className="space-y-2 text-sm mt-6 flex-1">
                <li className="flex gap-2"><Check className="h-4 w-4 text-primary mt-0.5" />{FREE_AI_PER_DAY} AI requests a day</li>
                <li className="flex gap-2"><Check className="h-4 w-4 text-primary mt-0.5" />{FREE_MOCKS_PER_MONTH} mock test a month</li>
                <li className="flex gap-2"><Check className="h-4 w-4 text-primary mt-0.5" />Diagnostic test</li>
                <li className="flex gap-2"><Check className="h-4 w-4 text-primary mt-0.5" />Practice, lessons & streaks</li>
              </ul>
              <Button className="w-full mt-8" variant="outline" asChild>
                <Link to={user ? "/dashboard" : "/signup"}>{user ? "Go to dashboard" : "Start free"}</Link>
              </Button>
            </div>

            {/* Pro monthly */}
            {monthly && (
              <div className="bg-card border border-border rounded-3xl p-8 flex flex-col">
                <h2 className="text-xl font-bold">Pro Monthly</h2>
                <p className="text-muted-foreground text-sm mt-1">Flexible, 30 days at a time</p>
                <p className="text-4xl font-bold mt-6">{formatRupees(monthly.amountPaise)}</p>
                <p className="text-sm text-muted-foreground">per 30 days</p>
                <ul className="space-y-2 text-sm mt-6 flex-1">
                  <li className="flex gap-2"><Check className="h-4 w-4 text-primary mt-0.5" />Unlimited AI Tutor & doubts</li>
                  <li className="flex gap-2"><Check className="h-4 w-4 text-primary mt-0.5" />Every mock test</li>
                  <li className="flex gap-2"><Check className="h-4 w-4 text-primary mt-0.5" />Unlimited AI flashcards & summaries</li>
                </ul>
                <div className="mt-8">{proCta("Get Pro Monthly")}</div>
              </div>
            )}

            {/* Pro yearly */}
            {yearly && (
              <div className="relative bg-card border-2 border-primary rounded-3xl p-8 flex flex-col shadow-lg shadow-primary/10">
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary text-primary-foreground text-xs font-semibold px-3 py-1">
                  Best value
                </span>
                <h2 className="text-xl font-bold">Pro Yearly</h2>
                <p className="text-muted-foreground text-sm mt-1">For the whole exam season</p>
                <p className="text-4xl font-bold mt-6">{formatRupees(yearly.amountPaise)}</p>
                <p className="text-sm text-muted-foreground">
                  per year, {formatRupees(Math.round(yearly.amountPaise / 12))}/month
                </p>
                <ul className="space-y-2 text-sm mt-6 flex-1">
                  <li className="flex gap-2"><Check className="h-4 w-4 text-primary mt-0.5" />Everything in Pro Monthly</li>
                  {monthly && (
                    <li className="flex gap-2">
                      <Check className="h-4 w-4 text-primary mt-0.5" />
                      Save {Math.round(100 - (yearly.amountPaise / (monthly.amountPaise * 12)) * 100)}% vs monthly
                    </li>
                  )}
                </ul>
                <div className="mt-8">{proCta("Get Pro Yearly")}</div>
              </div>
            )}
          </div>

          {/* Comparison */}
          <div className="mt-20 bg-card border border-border rounded-3xl overflow-x-auto">
            <table className="w-full text-center">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left p-4 font-semibold">Compare plans</th>
                  <th className="p-4 font-semibold w-36">Free</th>
                  <th className="p-4 font-semibold w-36 text-primary">Pro</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row) => (
                  <tr key={row.feature} className="border-b border-border last:border-0">
                    <td className="text-left p-4 text-sm">{row.feature}</td>
                    <td className="p-4"><Cell value={row.free} /></td>
                    <td className="p-4"><Cell value={row.pro} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* FAQ */}
          <div className="mt-20 max-w-3xl mx-auto">
            <h2 className="text-2xl font-bold text-center mb-8">Questions</h2>
            <div className="space-y-4">
              {FAQ.map((f) => (
                <div key={f.q} className="bg-card border border-border rounded-2xl p-6">
                  <h3 className="font-semibold">{f.q}</h3>
                  <p className="text-sm text-muted-foreground mt-2">{f.a}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Pricing;
