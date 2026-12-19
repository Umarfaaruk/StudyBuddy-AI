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

/** In-memory copy per user: prompt builders read this, never only localStorage. */
const memory = new Map<string, AppSettings>();
/** Whether the in-memory copy still has to reach the account. */
const memoryPending = new Map<string, boolean>();
/** Bumped by every save, so a load that started earlier cannot overwrite it. */
const saveVersion = new Map<string, number>();
/** One in-flight load per user, so callers can wait for it. */
const loading = new Map<string, Promise<AppSettings>>();
/** Saves run one after another, in the order they were made. */
let saveChain: Promise<unknown> = Promise.resolve();

interface CachedEntry { settings: AppSettings; pending: boolean }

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

function readCache(uid: string): CachedEntry | null {
  try {
    const raw = localStorage.getItem(storageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // Older entries were the bare settings object.
    if (parsed && typeof parsed === "object" && "settings" in parsed) {
      return { settings: normalise(parsed.settings), pending: !!parsed.pending };
    }
    return { settings: normalise(parsed), pending: false };
  } catch {
    return null;
  }
}

function remember(uid: string, settings: AppSettings, pending: boolean) {
  memory.set(uid, settings);
  memoryPending.set(uid, pending);
  try {
    localStorage.setItem(storageKey(uid), JSON.stringify({ settings, pending }));
  } catch {
    /* storage full or blocked: the in-memory copy and the DB still hold it */
  }
}

/** Synchronous read for prompt builders. Defaults until settings are loaded. */
export function getCachedAppSettings(uid: string | null = currentUid): AppSettings {
  if (!uid) return DEFAULT_APP_SETTINGS;
  return memory.get(uid) ?? readCache(uid)?.settings ?? DEFAULT_APP_SETTINGS;
}

async function upload(uid: string, s: AppSettings): Promise<boolean> {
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

async function loadInner(uid: string): Promise<AppSettings> {
  const versionAtStart = saveVersion.get(uid) ?? 0;
  // This tab's in-memory copy is the newest local state: localStorage can lag
  // behind it when a cache write failed, so only fall back to storage when
  // nothing is in memory yet.
  const stored = readCache(uid);
  const cached: CachedEntry | null = memory.has(uid)
    ? { settings: memory.get(uid)!, pending: memoryPending.get(uid) ?? false }
    : stored;

  // A local change that never reached the account wins: push it up first
  // instead of letting older account data overwrite it.
  if (cached?.pending) {
    const local = cached.settings;
    memory.set(uid, local);
    memoryPending.set(uid, true);
    if (await upload(uid, local)) {
      if ((saveVersion.get(uid) ?? 0) === versionAtStart && memory.get(uid) === local) remember(uid, local, false);
    }
    return getCachedAppSettings(uid);
  }

  try {
    const { data, error } = await supabase
      .from("user_preferences")
      .select("app_settings")
      .eq("user_id", uid)
      .maybeSingle();
    if (error) throw error;
    // A save made while this read was in flight is newer than its answer.
    if ((saveVersion.get(uid) ?? 0) !== versionAtStart) return getCachedAppSettings(uid);
    if (data?.app_settings && Object.keys(data.app_settings).length) {
      const s = normalise(data.app_settings);
      remember(uid, s, false);
      return s;
    }
  } catch (err) {
    console.warn("[appSettings] load fell back to local copy:", err);
  }
  const fallback = cached?.settings ?? DEFAULT_APP_SETTINGS;
  memory.set(uid, memory.get(uid) ?? fallback);
  return getCachedAppSettings(uid);
}

export function loadAppSettings(uid: string): Promise<AppSettings> {
  currentUid = uid;
  const inflight = loading.get(uid);
  if (inflight) return inflight;
  const p = loadInner(uid).finally(() => loading.delete(uid));
  loading.set(uid, p);
  return p;
}

/**
 * Saves are queued so two quick toggles land in the order they were made.
 * Returns true when saved to the account, false when only saved locally
 * (kept as pending and retried on the next load).
 */
export function saveAppSettings(uid: string, s: AppSettings): Promise<boolean> {
  currentUid = uid;
  saveVersion.set(uid, (saveVersion.get(uid) ?? 0) + 1);
  remember(uid, s, true);
  const run = saveChain.then(async () => {
    const ok = await upload(uid, s);
    // Only clear "pending" if no newer save replaced this one meanwhile.
    if (ok && memory.get(uid) === s) remember(uid, s, false);
    return ok;
  });
  saveChain = run.catch(() => undefined);
  return run;
}

/** Remember whose settings getCachedAppSettings should read. */
export function setAppSettingsUser(uid: string | null) {
  currentUid = uid;
}

/**
 * Tutor style lines for a prompt, after waiting for an in-flight settings load
 * (so a first message on a new device uses the saved tone, not the default).
 */
export async function getTutorStyleInstruction(): Promise<string> {
  const uid = currentUid;
  if (uid) {
    const inflight = loading.get(uid);
    if (inflight) await inflight.catch(() => undefined);
  }
  return tutorStyleInstruction(getCachedAppSettings(uid));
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
