import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import BrandMark from "@/components/BrandMark";
import { useAuth } from "@/contexts/AuthContext";
import { postGuardianConsent } from "@/hooks/useGuardianConsent";
import type { ConsentRecord, ConsentState } from "@/lib/guardianConsent";

function ResendForm({ record }: { record: ConsentRecord }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState(record.guardian_email);
  const [sending, setSending] = useState(false);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await postGuardianConsent({ action: "resend", guardianEmail: email.trim() }, true);
      toast.success(`Email sent to ${email.trim()}. Ask them to check spam too.`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSending(false);
      queryClient.invalidateQueries({ queryKey: ["guardian-consent", user?.uid] });
    }
  };

  return (
    <form onSubmit={send} className="flex flex-col sm:flex-row gap-2">
      <Input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        aria-label="Parent or guardian's email"
        className="sm:max-w-xs"
      />
      <Button type="submit" variant="outline" disabled={sending} className="gap-2">
        {sending && <Loader2 className="h-4 w-4 animate-spin" />}
        Send email again
      </Button>
    </form>
  );
}

/** Reminder above the page while the guardian has not answered. */
export function GuardianConsentBanner({ record, state }: { record: ConsentRecord; state: ConsentState }) {
  if (state.status !== "pending") return null;
  return (
    <div role="status" className="m-4 rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex items-start gap-3">
        <MailCheck className="h-5 w-5 text-foreground flex-shrink-0 mt-0.5" />
        <p className="text-sm text-foreground">
          <strong>Ask your parent or guardian to confirm.</strong>{" "}
          {record.verification_sent_at ? "We emailed them a link." : "We could not email them yet."}
          {state.daysLeft !== null &&
            ` Your account will pause in ${state.daysLeft} ${state.daysLeft === 1 ? "day" : "days"} if they do not confirm.`}
        </p>
      </div>
      <ResendForm record={record} />
    </div>
  );
}

/** Replaces the app when the guardian refused, or did not confirm in time. */
export function GuardianConsentLock({ record, state }: { record: ConsentRecord; state: ConsentState }) {
  const { signOut } = useAuth();
  const declined = state.status === "declined";
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-8 space-y-5">
        <BrandMark size="md" />
        <h1 className="font-display text-2xl font-bold text-foreground tracking-tight">
          {declined ? "Your account is paused" : "Your parent or guardian needs to confirm"}
        </h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          {declined
            ? "Your parent or guardian did not give permission for this account. If they change their mind, they can open the link in their email again or write to support@studybudieai.com."
            : "Your account is paused until they open the link we emailed and agree. Your progress is saved. Come back to this page after they confirm."}
        </p>
        {!declined && <ResendForm record={record} />}
        <Button variant="ghost" onClick={() => void signOut()} className="px-0">Log out</Button>
      </div>
    </div>
  );
}
