import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { lessonCompletion } from "@/lib/lessonCompletion";

/**
 * Lessons finished out of all lessons the student can open (official courses
 * plus their own). The key starts with ["topics", uid] so finishing a lesson or
 * adding a course refreshes it together with the course list.
 */
export function useLessonCompletion() {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["topics", user?.uid, "completion"],
    enabled: !!user,
    queryFn: async () => {
      if (!user) return null;
      const [topics, progress] = await Promise.all([
        supabase.from("topics").select("id, lesson_count").or(`is_custom.eq.false,user_id.eq.${user.uid}`),
        supabase.from("lesson_progress").select("topic_id, completed_lessons").eq("user_id", user.uid),
      ]);
      if (topics.error) throw topics.error;
      if (progress.error) throw progress.error;
      return lessonCompletion(topics.data ?? [], progress.data ?? []);
    },
  });
  return data ?? { completed: 0, total: 0, pct: 0 };
}
