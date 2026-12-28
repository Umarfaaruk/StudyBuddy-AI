import { supabase } from "@/lib/supabase";
import { must } from "@/lib/dbWrite";

interface NewLesson {
  title: string;
  content: string;
  position: number;
}

/**
 * Save a generated course: the topic, then its lessons. Throws if either is
 * rejected, and takes the topic back out if the lessons fail, so the student
 * never gets a course that opens to "No lessons found".
 */
export async function saveCourse(
  topic: { user_id: string; title: string } & Record<string, unknown>,
  lessons: NewLesson[]
): Promise<string> {
  const id = crypto.randomUUID();
  await must(
    supabase.from("topics").insert({ ...topic, id, is_custom: true, lesson_count: lessons.length }),
    "save your course"
  );
  try {
    await must(
      supabase.from("lessons").insert(lessons.map((l) => ({ ...l, topic_id: id }))),
      "save your course lessons"
    );
  } catch (err) {
    await supabase.from("topics").delete().eq("id", id);
    throw err;
  }
  return id;
}
