import { User, Zap, Trophy, BookOpen, Clock, Flame, Settings, ArrowRight, Camera } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { must } from "@/lib/dbWrite";
import { activeStreak, nextXpMilestone } from "@/lib/xpRules";
import { toDateKey } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useRef } from "react";

const Profile = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ["profile", user?.uid],
    queryFn: async () => {
      if (!user) return null;
      try {
        const { data, error } = await supabase.from("profiles").select("*").eq("id", user.uid).maybeSingle();
        if (error) throw error;
        return data ?? null;
      } catch (error) {
        console.error("[Profile] Profile load error:", error);
        throw error;
      }
    },
    enabled: !!user,
  });

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ["profile-stats", user?.uid],
    queryFn: async () => {
      if (!user) return null;
      try {
        // XP — sum of xp_logs (de-dup enforced by DB unique index)
        const { data: xpRows } = await supabase.from("xp_logs").select("xp_amount").eq("user_id", user.uid);
        const totalXp = (xpRows ?? []).reduce((sum, r) => sum + (r.xp_amount || 0), 0);

        // Streak
        const { data: streakRow } = await supabase.from("user_streaks").select("*").eq("user_id", user.uid).maybeSingle();
        const streak = streakRow ?? { current_streak: 0, longest_streak: 0 };

        // Quiz attempts (count)
        const { count: quizCountRaw } = await supabase
          .from("quiz_attempts").select("*", { count: "exact", head: true }).eq("user_id", user.uid);
        const quizCount = quizCountRaw ?? 0;

        // Study sessions
        const { data: sessionRows } = await supabase.from("study_sessions").select("duration_seconds").eq("user_id", user.uid);
        const totalStudySeconds = (sessionRows ?? []).reduce((sum, r) => sum + (r.duration_seconds || 0), 0);

        // Lessons completed. This used to be reported as `quizCount`, so the
        // "Lessons Done" tile silently mirrored "Quizzes Taken" — a student who
        // had taken six quizzes and finished one lesson was told they had
        // finished six. lesson_progress.completed_lessons is a text[] of lesson
        // ids per topic, so the real figure is the total length across rows.
        const { data: progressRows } = await supabase
          .from("lesson_progress").select("completed_lessons").eq("user_id", user.uid);
        const lessonsCompleted = (progressRows ?? []).reduce(
          (sum, r) => sum + (Array.isArray(r.completed_lessons) ? r.completed_lessons.length : 0),
          0
        );

        return {
          totalXp,
          level: Math.floor(totalXp / 200) + 1,
          levelProgress: totalXp % 200,
          streak: streak,
          quizCount: quizCount,
          lessonsCompleted,
          studyHours: (totalStudySeconds / 3600).toFixed(1),
          badges: [],
        };
      } catch (error) {
        console.error("[Profile] Stats load error:", error);
        return {
          totalXp: 0,
          level: 1,
          levelProgress: 0,
          streak: { current_streak: 0 },
          quizCount: 0,
          lessonsCompleted: 0,
          studyHours: "0",
          badges: [],
        };
      }
    },
    enabled: !!user,
  });

  // Upload avatar to Supabase Storage, store only the public URL on the profile
  // row (avoids embedding large base64 data in the database).
  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be under 5MB");
      return;
    }

    const uploadToast = toast.loading("Uploading profile picture...");
    try {
      // Resize to 200x200 via canvas before uploading to save Storage space
      const resizedBlob = await new Promise<Blob>((resolve, reject) => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        const img = document.createElement("img");
        const reader = new FileReader();

        reader.onload = (ev) => {
          img.onload = () => {
            const size = 200;
            canvas.width = size;
            canvas.height = size;
            const minDim = Math.min(img.width, img.height);
            const sx = (img.width - minDim) / 2;
            const sy = (img.height - minDim) / 2;
            ctx?.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
            canvas.toBlob(
              (blob) => {
                if (blob) resolve(blob);
                else reject(new Error("Canvas toBlob failed"));
              },
              "image/jpeg",
              0.85
            );
          };
          img.onerror = () => reject(new Error("Image load failed"));
          img.src = ev.target?.result as string;
        };
        reader.onerror = () => reject(new Error("FileReader failed"));
        reader.readAsDataURL(file);
      });

      // Upload to Supabase Storage at avatars/{uid}/profile.jpg
      const path = `${user.uid}/profile.jpg`;
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, resizedBlob, { contentType: "image/jpeg", upsert: true });
      if (uploadError) throw uploadError;
      // Cache-bust so the new image shows immediately
      const { data: publicUrl } = supabase.storage.from("avatars").getPublicUrl(path);
      const downloadURL = `${publicUrl.publicUrl}?t=${Date.now()}`;

      // Save only the URL (not base64) to the profile row.
      // Through must(): supabase-js resolves with { error } instead of
      // throwing, so this update used to fail silently — the file reached
      // Storage, the row kept the old URL, and the user still got
      // "Profile picture updated!" before the picture reverted on reload.
      await must(
        supabase.from("profiles").update({
          avatar_url: downloadURL,
          updated_at: new Date().toISOString(),
        }).eq("id", user.uid),
        "save your profile picture"
      );

      // One key now feeds the sidebar, the admin gate and the route guard too.
      queryClient.invalidateQueries({ queryKey: ["profile", user.uid] });
      toast.dismiss(uploadToast);
      toast.success("Profile picture updated!");
    } catch (err) {
      toast.dismiss(uploadToast);
      console.error("[Profile] Avatar upload error:", err);
      toast.error("Failed to update profile picture. Please try again.");
    }

    // Reset file input so the same file can be re-selected if needed
    e.target.value = "";
  };

  const isLoading = profileLoading || statsLoading;
  const displayName = profile?.full_name ?? "Student";
  const gradeLevel = profile?.grade_level ?? "—";
  const xpProgress = (stats?.totalXp ?? 0);
  const nextMilestone = nextXpMilestone(xpProgress);
  const milestonePct = Math.round((xpProgress / nextMilestone) * 100);

  return (
    <div className="p-6 md:p-8 max-w-3xl mx-auto space-y-6">

      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-gray-500">
        <Link to="/dashboard" className="hover:text-gray-900">Home</Link>
        <span>›</span>
        <span className="text-gray-900 font-medium">Profile</span>
      </div>

      {/* Profile header card */}
      <div className="bg-white border border-gray-100 shadow-sm rounded-2xl p-6 flex flex-col sm:flex-row items-center gap-6">
        {/* Avatar — clickable for upload */}
        {/* A real <button>, not a clickable <div>: the div had tabIndex -1, no
            role and no accessible name, so the only way to change your picture
            was a mouse. Keyboard and screen-reader users had no control here
            at all. */}
        <button
          type="button"
          className="relative h-20 w-20 rounded-full flex-shrink-0 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#29ABE2] focus-visible:ring-offset-2 rounded-full"
          onClick={() => avatarInputRef.current?.click()}
          aria-label="Change profile picture"
          title="Click to change profile picture"
        >
          {profile?.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={displayName}
              className="h-20 w-20 rounded-full object-cover border-2 border-gray-100 group-hover:border-[#29ABE2] transition-colors"
            />
          ) : (
            <div className="h-20 w-20 rounded-full bg-[#29ABE2] flex items-center justify-center group-hover:bg-[#29ABE2]/80 transition-colors">
              <User className="h-10 w-10 text-white" />
            </div>
          )}
          <div className="absolute bottom-0 right-0 h-7 w-7 rounded-full bg-card border-2 border-gray-100 flex items-center justify-center shadow-sm group-hover:border-[#29ABE2] transition-colors">
            <Camera className="h-3.5 w-3.5 text-gray-500 group-hover:text-primary" />
          </div>
        </button>
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={handleAvatarChange}
        />

        <div className="flex-1 text-center sm:text-left">
          {isLoading ? (
            <>
              <Skeleton className="h-6 w-40 mb-2 mx-auto sm:mx-0" />
              <Skeleton className="h-4 w-28 mx-auto sm:mx-0" />
            </>
          ) : (
            <>
              <h1 className="text-xl font-bold text-gray-900">{displayName}</h1>
              <p className="text-sm text-gray-500 mt-0.5">
                {gradeLevel}{profile?.stream ? ` · ${profile.stream}` : ""}{profile?.place ? ` · ${profile.place}` : ""}
              </p>
              {profile?.bio && (
                <p className="text-xs text-gray-500 mt-1 italic">{profile.bio}</p>
              )}
            </>
          )}

          {/* XP / Streak row */}
          <div className="flex items-center gap-4 mt-3 justify-center sm:justify-start flex-wrap">
            <div className="flex items-center gap-1">
              <Zap className="h-4 w-4 text-[#f4a261]" />
              <span className="text-sm font-bold text-gray-900">
                {(stats?.totalXp ?? 0).toLocaleString()} XP
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Flame className="h-4 w-4 text-red-500" />
              <span className="text-sm font-bold text-gray-900">
                {activeStreak(stats?.streak, toDateKey(new Date()))} days
              </span>
            </div>
          </div>

          {/* XP progress bar */}
          {!isLoading && (
            <div className="mt-3 max-w-xs mx-auto sm:mx-0">
              <div className="flex justify-between text-xs text-gray-500 mb-1">
                <span>{xpProgress.toLocaleString()} XP</span>
                <span>Next milestone: {nextMilestone.toLocaleString()} XP</span>
              </div>
              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-green-500 rounded-full transition-all duration-700"
                  style={{ width: `${milestonePct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <Link to="/settings">
          <Button variant="outline" size="sm" className="gap-2 flex-shrink-0">
            <Settings className="h-4 w-4" /> Edit Profile
          </Button>
        </Link>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { icon: BookOpen, label: "Lessons Done",  value: stats?.lessonsCompleted ?? 0,          color: "text-primary" },
          { icon: Trophy,   label: "Quizzes Taken", value: stats?.quizCount ?? 0,                 color: "text-[#f4a261]" },
          { icon: Clock,    label: "Study Hours",   value: `${stats?.studyHours ?? "0.0"}h`,      color: "text-green-500" },
          { icon: Flame,    label: "Best Streak",   value: `${stats?.streak?.longest_streak ?? 0}d`, color: "text-red-500" },
        ].map((s) => (
          <div key={s.label} className="bg-white border border-gray-100 shadow-sm rounded-2xl p-4 text-center">
            {isLoading ? (
              <>
                <Skeleton className="h-5 w-5 mx-auto mb-2" />
                <Skeleton className="h-6 w-12 mx-auto mb-1" />
                <Skeleton className="h-3 w-20 mx-auto" />
              </>
            ) : (
              <>
                <s.icon className={`h-5 w-5 ${s.color} mx-auto mb-2`} />
                <div className="text-xl font-bold text-gray-900">{s.value}</div>
                <div className="text-xs text-gray-500 mt-0.5">{s.label}</div>
              </>
            )}
          </div>
        ))}
      </div>

      {/* Recent badges */}
      {(stats?.badges?.length ?? 0) > 0 && (
        <div className="bg-white border border-gray-100 shadow-sm rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-gray-900 text-sm">Recent Achievements</h3>
            <Link to="/achievements" className="text-xs text-primary hover:underline flex items-center gap-1">
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {stats?.badges?.slice(0, 4).map((b) => (
              <div
                key={(b as { achievement_id: string }).achievement_id}
                className="bg-gray-100 rounded-lg p-3 text-center"
              >
                <div className="text-2xl mb-1">
                  {(b as { achievements?: { icon?: string } }).achievements?.icon ?? "🏆"}
                </div>
                <div className="text-xs font-medium text-gray-900 truncate">
                  {(b as { achievements?: { name?: string } }).achievements?.name ?? "Badge"}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick links */}
      <div className="grid grid-cols-2 gap-4">
        <Link
          to="/progress"
          className="flex items-center gap-3 bg-white border border-gray-100 shadow-sm rounded-2xl p-4 hover:border-[#29ABE2]/40 transition-colors group"
        >
          <div className="h-9 w-9 rounded-lg bg-[#29ABE2]/10 flex items-center justify-center">
            <Trophy className="h-4 w-4 text-primary" />
          </div>
          <div>
            <div className="text-sm font-medium text-gray-900">View Progress</div>
            <div className="text-xs text-gray-500">Detailed analytics</div>
          </div>
          <ArrowRight className="h-4 w-4 text-gray-500 ml-auto group-hover:text-primary transition-colors" />
        </Link>

        <Link
          to="/achievements"
          className="flex items-center gap-3 bg-white border border-gray-100 shadow-sm rounded-2xl p-4 hover:border-[#29ABE2]/40 transition-colors group"
        >
          <div className="h-9 w-9 rounded-lg bg-[#f4a261]/10 flex items-center justify-center">
            <Zap className="h-4 w-4 text-[#f4a261]" />
          </div>
          <div>
            <div className="text-sm font-medium text-gray-900">Achievements</div>
            <div className="text-xs text-gray-500">Badges & rewards</div>
          </div>
          <ArrowRight className="h-4 w-4 text-gray-500 ml-auto group-hover:text-[#f4a261] transition-colors" />
        </Link>
      </div>
    </div>
  );
};

export default Profile;
