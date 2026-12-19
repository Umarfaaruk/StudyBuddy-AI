import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile, useRefreshProfile } from "@/hooks/useProfile";
import { useExamTracks } from "@/lib/examTracks";
import { onboardingCopy } from "@/content/examPrepCopy";
import { toDateKey } from "@/lib/utils";

/**
 * Change exam and exam date after onboarding.
 *
 * Onboarding tells students "you can change it later" and migration 0008d
 * documents profiles.exam_track_id as student-editable, but no screen offered
 * it: a student who picked the wrong exam, or whose exam got rescheduled, was
 * stuck with a wrong syllabus or a wrong countdown forever.
 */
const ExamSettingsCard = ({ onDone }: { onDone?: () => void }) => {
  const { user } = useAuth();
  const { data: profile } = useProfile();
  const { data: tracks, isLoading: tracksLoading } = useExamTracks();
  const refreshProfile = useRefreshProfile();
  const queryClient = useQueryClient();

  const [trackId, setTrackId] = useState("");
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTrackId(profile?.exam_track_id ?? "");
    setDate(profile?.target_exam_date?.slice(0, 10) ?? "");
  }, [profile?.exam_track_id, profile?.target_exam_date]);

  const dirty =
    trackId !== (profile?.exam_track_id ?? "") ||
    date !== (profile?.target_exam_date?.slice(0, 10) ?? "");

  const save = async () => {
    if (!user || !trackId) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ exam_track_id: trackId, target_exam_date: date || null })
        .eq("id", user.uid);
      if (error) throw error;
      await refreshProfile();
      // Everything keyed on the track (countdown, hub, mocks) must refetch.
      queryClient.invalidateQueries({ queryKey: ["student-exam-context"] });
      queryClient.invalidateQueries({ queryKey: ["exam-prep-overview"] });
      toast.success("Exam details updated");
      onDone?.();
    } catch (err) {
      console.error("[ExamSettingsCard] save failed:", err);
      toast.error("Couldn't save. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  // Local date, so the picker does not jump to tomorrow in the evening (UTC).
  const today = toDateKey(new Date());

  return (
    <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <h2 className="text-base font-bold text-foreground flex items-center gap-2">
        <Settings2 className="h-4 w-4 text-primary" /> Exam details
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm">
          <span className="font-medium text-foreground">{onboardingCopy.examPickerLabel}</span>
          <select
            value={trackId}
            onChange={(e) => setTrackId(e.target.value)}
            disabled={tracksLoading || saving}
            className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {!trackId && <option value="">Select an exam</option>}
            {(tracks ?? []).map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="font-medium text-foreground">{onboardingCopy.examDateLabel}</span>
          <input
            type="date"
            value={date}
            min={today}
            onChange={(e) => setDate(e.target.value)}
            disabled={saving}
            className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">{onboardingCopy.examDateHelp}</p>
      <div className="flex justify-end gap-2">
        {onDone && (
          <Button variant="ghost" size="sm" onClick={onDone} disabled={saving}>Cancel</Button>
        )}
        <Button size="sm" onClick={save} disabled={!dirty || !trackId || saving}>
          {saving && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
          Save
        </Button>
      </div>
    </div>
  );
};

export default ExamSettingsCard;
