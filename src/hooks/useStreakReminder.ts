import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useNotifications } from "@/contexts/NotificationContext";
import { getCachedAppSettings, loadAppSettings } from "@/lib/appSettings";

/** From this local hour onward an unbroken streak with no study today gets a nudge. */
const REMINDER_HOUR = 18;

/**
 * Settings → Notifications → "Streak reminders".
 *
 * Once per day, in the evening, if the student has a running streak but has
 * logged no study time today, drop one in-app notification. The once-a-day
 * guard is a localStorage key, so reloading the dashboard never stacks them.
 */
export function useStreakReminder(currentStreak: number, todaySeconds: number, ready: boolean) {
  const { user } = useAuth();
  const { addNotification } = useNotifications();

  useEffect(() => {
    if (!user || !ready || currentStreak <= 0 || todaySeconds > 0) return;
    const now = new Date();
    if (now.getHours() < REMINDER_HOUR) return;

    const dayKey = `sb_streak_reminded:${user.uid}:${now.toDateString()}`;
    try {
      if (localStorage.getItem(dayKey)) return;
    } catch {
      return;
    }

    let cancelled = false;
    (async () => {
      await loadAppSettings(user.uid);
      if (cancelled || !getCachedAppSettings().notifications.streakReminder) return;
      try {
        localStorage.setItem(dayKey, "1");
      } catch {
        return;
      }
      await addNotification({
        title: "Keep your streak alive 🔥",
        message: `You're on a ${currentStreak}-day streak. A 10-minute session today keeps it going.`,
        type: "streak",
        icon: "🔥",
      });
    })();
    return () => { cancelled = true; };
  }, [user, ready, currentStreak, todaySeconds, addNotification]);
}
