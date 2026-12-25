import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import BrandMark from "@/components/BrandMark";
import { postGuardianConsent } from "@/hooks/useGuardianConsent";

/** Where the link in the guardian's email lands. No account needed. */

interface ConsentView {
  status: "pending" | "approved" | "declined";
  studentName: string;
  guardianName: string;
  relationship: string;
}

const ParentConsent = () => {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [view, setView] = useState<ConsentView | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<"approve" | "decline" | null>(null);

  useEffect(() => {
    let cancelled = false;
    postGuardianConsent<ConsentView>({ action: "lookup", token })
      .then((v) => { if (!cancelled) setView(v); })
      .catch((e) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [token]);

  const answer = async (action: "approve" | "decline") => {
    setSaving(action);
    setError("");
    try {
      setView(await postGuardianConsent<ConsentView>({ action, token }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(null);
    }
  };

  const heading = !view
    ? "Parent or guardian permission"
    : view.status === "approved"
      ? "Thank you, you have agreed"
      : view.status === "declined"
        ? "You did not agree"
        : `Can ${view.studentName} use StudyBudieai?`;

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <main className="w-full max-w-lg rounded-2xl border border-border bg-card p-8 space-y-5">
        <BrandMark size="md" />
        <h1 className="font-display text-2xl font-bold text-foreground tracking-tight">{heading}</h1>

        {!view && !error && (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading" />
        )}

        {view?.status === "pending" && (
          <div className="text-sm text-muted-foreground leading-relaxed space-y-3">
            <p>
              Hello {view.guardianName}. {view.studentName} is preparing for exams with StudyBudieai
              and named you as their {view.relationship === "Legal guardian" ? "legal guardian" : view.relationship.toLowerCase()}.
              Because they are under 18, we need your permission.
            </p>
            <p>If you agree, we will keep:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>their name, email address and date of birth, and your name and email address</li>
              <li>their exam choice, answers, scores and study time</li>
              <li>questions and files they send to the AI tutor</li>
            </ul>
            <p>
              We do not show targeted advertising. The details are in our{" "}
              <Link to="/privacy" target="_blank" className="text-foreground underline">Privacy Policy</Link> and{" "}
              <Link to="/terms" target="_blank" className="text-foreground underline">Terms</Link>.
            </p>
          </div>
        )}

        {view?.status === "approved" && (
          <p className="text-sm text-muted-foreground leading-relaxed">
            {view.studentName} can use StudyBudieai. To see, correct or delete their information,
            write to support@studybudieai.com. You can withdraw your permission below, or by email at any time.
          </p>
        )}

        {view?.status === "declined" && (
          <p className="text-sm text-muted-foreground leading-relaxed">
            The account is paused and {view.studentName} cannot log in. To have their information
            deleted, write to support@studybudieai.com. If this was a mistake, you can agree below.
          </p>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        {view && (
          <div className="flex flex-col sm:flex-row gap-3">
            {view.status !== "approved" && (
              <Button onClick={() => answer("approve")} disabled={!!saving} className="h-11 gap-2">
                {saving === "approve" && <Loader2 className="h-4 w-4 animate-spin" />}
                I agree
              </Button>
            )}
            {view.status !== "declined" && (
              <Button variant="outline" onClick={() => answer("decline")} disabled={!!saving} className="h-11 gap-2">
                {saving === "decline" && <Loader2 className="h-4 w-4 animate-spin" />}
                {view.status === "approved" ? "Withdraw my permission" : "I do not agree"}
              </Button>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default ParentConsent;
