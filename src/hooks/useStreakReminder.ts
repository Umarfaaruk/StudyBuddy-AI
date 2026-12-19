import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useNotifications } from "@/contexts/NotificationContext";
import { loadAppSettings } from "@/lib/appSettings";
import { toDateKey as localDayKey } from "@/lib/utils";

/** From this local hour onward an at-risk streak gets a nudge. */
const REMINDER_HOUR = 18;


/**
 * True when today's study can still extend the streak: it was last extended
 * yesterday. A stored streak whose last day is older is already broken (it is
 * only reset on the next save), and one extended today needs no reminder.
 */
export function streakAtRisk(currentStreak: number, lastStudyDate: string | null | undefined, now = new Date()): boolean {
  if (currentStreak <= 0 || !lastStudyDate) return false;
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return lastStudyDate.slice(0, 10) === localDayKey(y);
}

/**
 * Settings → Notifications → "Streak reminders".
 *
 * Once per day, from the evening, if the streak was last extended yesterday and
 * nothing is logged today, add one in-app notification. The daily marker is
 * written only after the insert succeeds, so a failed attempt can retry. If
 * the dashboard is opened before the evening, a timer re-checks at that hour.
 */
export function useStreakReminder(
  currentStreak: number,
  lastStudyDate: string | null | undefined,
  todaySeconds: number,
  ready: boolean
) {
  const { user } = useAuth();
  const { addNotification } = useNotifications();
  // Bumped by the evening timer so the effect re-runs at REMINDER_HOUR.
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!user || !ready || todaySeconds > 0 || !streakAtRisk(currentStreak, lastStudyDate)) return;
    const now = new Date();

    if (now.getHours() < REMINDER_HOUR) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), REMINDER_HOUR, 0, 5);
      const t = window.setTimeout(() => setTick((n) => n + 1), at.getTime() - now.getTime());
      return () => window.clearTimeout(t);
    }

    const dayKey = `sb_streak_reminded:${user.uid}:${localDayKey(now)}`;
    try {
      if (localStorage.getItem(dayKey)) return;
    } catch {
      return;
    }

    let cancelled = false;
    (async () => {
      const settings = await loadAppSettings(user.uid);
      if (cancelled || !settings.notifications.streakReminder) return;
      const stored = await addNotification({
        title: "Keep your streak alive 🔥",
        message: `You're on a ${currentStreak}-day streak. A 10-minute session today keeps it going.`,
        type: "streak",
        icon: "🔥",
      });
      if (!stored) return;
      try {
        localStorage.setItem(dayKey, "1");
      } catch {
        /* without the marker we may remind once more today; acceptable */
      }
    })();
    return () => { cancelled = true; };
  }, [user, ready, currentStreak, lastStudyDate, todaySeconds, addNotification, tick]);
}
