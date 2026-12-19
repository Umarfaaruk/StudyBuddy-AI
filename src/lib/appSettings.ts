import { supabase } from "@/lib/supabase";

/**
 * APP SETTINGS
 * ============
 * The AI-tutor and notification choices on the Settings page. Stored in
 * user_preferences.app_settings (migration 0020) so they follow the student
 * across devices, and mirrored to localStorage so prompt builders can read
 * them synchronously and the page still works before that migration is live.
 */

export type TutorTone = "academic" | "friendly" | "direct";

export interface AppSettings {
  tutorTone: TutorTone;
  socratic: boolean;
  notifications: {
    weeklyEmail: boolean;
    streakReminder: boolean;
  };
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  tutorTone: "academic",
  // Off by default: a student who asks a doubt mid-revision usually wants the
  // answer, and this used to be a decorative toggle that showed "on".
  socratic: false,
  notifications: { weeklyEmail: true, streakReminder: true },
};

const storageKey = (uid: string) => `sb_app_settings:${uid}`;
let currentUid: string | null = null;

function normalise(raw: unknown): AppSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<AppSettings>;
  const n = (r.notifications ?? {}) as Partial<AppSettings["notifications"]>;
  return {
    tutorTone: r.tutorTone === "friendly" || r.tutorTone === "direct" ? r.tutorTone : "academic",
    socratic: typeof r.socratic === "boolean" ? r.socratic : DEFAULT_APP_SETTINGS.socratic,
    notifications: {
      weeklyEmail: typeof n.weeklyEmail === "boolean" ? n.weeklyEmail : true,
      streakReminder: typeof n.streakReminder === "boolean" ? n.streakReminder : true,
    },
  };
}

function readCache(uid: string): AppSettings | null {
  try {
    const raw = localStorage.getItem(storageKey(uid));
    return raw ? normalise(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeCache(uid: string, s: AppSettings) {
  try {
    localStorage.setItem(storageKey(uid), JSON.stringify(s));
  } catch {
    /* storage full or blocked: the DB copy still holds it */
  }
}

/** Synchronous read for prompt builders. Defaults until settings are loaded. */
export function getCachedAppSettings(): AppSettings {
  return (currentUid && readCache(currentUid)) || DEFAULT_APP_SETTINGS;
}

export async function loadAppSettings(uid: string): Promise<AppSettings> {
  currentUid = uid;
  const cached = readCache(uid);
  try {
    const { data, error } = await supabase
      .from("user_preferences")
      .select("app_settings")
      .eq("user_id", uid)
      .maybeSingle();
    if (error) throw error;
    if (data?.app_settings && Object.keys(data.app_settings).length) {
      const s = normalise(data.app_settings);
      writeCache(uid, s);
      return s;
    }
  } catch (err) {
    // Most likely migration 0020 is not applied yet; fall back to the cache.
    console.warn("[appSettings] load fell back to local copy:", err);
  }
  return cached ?? DEFAULT_APP_SETTINGS;
}

/** Returns true when saved to the account, false when only saved locally. */
export async function saveAppSettings(uid: string, s: AppSettings): Promise<boolean> {
  currentUid = uid;
  writeCache(uid, s);
  try {
    const { error } = await supabase
      .from("user_preferences")
      .upsert({ user_id: uid, app_settings: s, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn("[appSettings] saved locally only:", err);
    return false;
  }
}

/** Remember whose settings getCachedAppSettings should read. */
export function setAppSettingsUser(uid: string | null) {
  currentUid = uid;
}

/**
 * Extra system-prompt lines for the conversational tutors (doubt solver, AI
 * chat, document tutor). Never added to JSON-producing prompts.
 */
export function tutorStyleInstruction(s: AppSettings = getCachedAppSettings()): string {
  const tone: Record<TutorTone, string> = {
    academic: "Tone: precise and academic. Use correct terminology and define it briefly.",
    friendly: "Tone: warm, encouraging and conversational, like a supportive senior student. Keep the rigour.",
    direct: "Tone: direct and concise. Lead with the answer, then only the essential steps. No filler.",
  };
  const lines = [tone[s.tutorTone]];
  if (s.socratic) {
    lines.push(
      "Socratic mode is ON: guide the student with one or two leading questions and hints before revealing the full solution. " +
        "If they ask for the answer outright, or have already attempted it, give the complete worked solution."
    );
  }
  return `\n\nStudent preferences:\n- ${lines.join("\n- ")}`;
}
