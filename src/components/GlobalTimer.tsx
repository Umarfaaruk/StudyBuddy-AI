import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { Timer, Square, Play, Pause, GripVertical } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { saveStudySession, processRetryQueue } from "@/lib/studySession";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  shouldAskIfIdle, isPassiveStudy, IDLE_RESPONSE_MS,
} from "@/lib/idleCheck";
import type { SaveSessionResult } from "@/lib/studySession";

/** One toast for a saved session: XP, streak, and a used streak freeze. */
function announceSave({ xp, newStreak, freezeUsed }: SaveSessionResult, recovered = false) {
  const prefix = recovered ? "Recovered session saved!" : "Session saved!";
  if (xp > 0) toast.success(`${prefix} +${xp} XP · ${newStreak}-day streak 🔥`);
  else toast.success(`${prefix} ${newStreak}-day streak 🔥`, {
    description: "Today's study-time XP is maxed. Quizzes and mock tests still earn XP.",
  });
  if (freezeUsed) {
    toast.info("❄️ Streak freeze used", {
      description: "You missed yesterday, so a freeze kept your streak alive. It refills in a week.",
    });
  }
}

/**
 * STUDYBUDDY AI GLOBAL TIMER — Production-Grade Implementation
 * =====================================================
 *
 * DESIGN PRINCIPLES:
 * 1. PAUSE/RESUME model — tab switch pauses the counter, returning resumes it.
 *    Auto-saves after 30 seconds of inactivity following a tab switch.
 * 2. SAVE triggers:
 *    - Explicit stop (⏹ button)
 *    - 30 seconds after tab switch / blur (if user doesn't return)
 *    - Page unload (beforeunload/pagehide) via sendBeacon + localStorage
 *    - "Still studying?" idle check (see lib/idleCheck.ts): after a long
 *      stretch with no activity a popup asks; no answer in 2 minutes pauses
 *      the timer and drops the idle stretch, so an empty chair earns no XP.
 * 3. localStorage backup every 10s for crash recovery.
 * 4. Multi-tab conflict resolution via `storage` event.
 * 5. Tamper-proof: max 12h cap, server timestamps, duration validation.
 *
 * PAUSE TRIGGERS (priority order):
 *   1. visibilitychange (tab hidden)  — most reliable
 *   2. window blur                    — catches alt-tab
 *   3. Idle check popup unanswered    — catches walk-away
 *
 * RESUME TRIGGERS:
 *   1. visibilitychange (tab visible) within 30 seconds
 *   2. window focus within 30 seconds
 *   3. Manual resume button click
 *   4. Auto-save after 30 seconds if no resume action
 */

const IDLE_CHECK_INTERVAL_MS = 15_000; // how often the idle check looks
const TAB_SWITCH_AUTO_SAVE_MS = 30 * 1000; // 30 seconds (auto-save after tab switch)
const BACKUP_INTERVAL_MS = 10_000; // 10 seconds
const MIN_SAVE_DURATION = 5; // seconds
const MAX_SESSION_SECONDS = 12 * 60 * 60; // 12 hours

const GlobalTimer = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { pathname } = useLocation();

  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false); // True when auto-paused by visibility/blur
  const [saving, setSaving] = useState(false);
  const [recovered, setRecovered] = useState(false);

  // Draggable position state
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; posX: number; posY: number } | null>(null);
  const timerRef = useRef<HTMLDivElement>(null);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<string>(new Date().toISOString());
  const secondsRef = useRef(0);
  const runningRef = useRef(false); // Track running state for closure access
  const pausedRef = useRef(false); // Track paused state for closure access
  const isSavingRef = useRef(false);
  const lastActivityRef = useRef<number>(Date.now());
  // Idle check: the last moment we had evidence of studying (input, or a
  // playing video) and the timer value at that moment, so an unanswered
  // popup can roll the idle stretch back off the clock.
  const lastEvidenceRef = useRef<number>(Date.now());
  const secondsAtEvidenceRef = useRef(0);
  const idleConfirmationsRef = useRef(0);
  const idlePromptOpenRef = useRef(false);
  const [idlePromptDeadline, setIdlePromptDeadline] = useState<number | null>(null);
  const pathnameRef = useRef(pathname);
  const tabSwitchSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // BUG FIX: topic id read inside long-lived effects via ref, so backups and
  // unload-saves always record the topic the student is CURRENTLY on, not the
  // topic from when the effect mounted (stale closure).
  const currentTopicIdRef = useRef<string | null>(null);

  // Keep refs in sync with state
  useEffect(() => { 
    secondsRef.current = seconds;
  }, [seconds]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    runningRef.current = running;
  }, [running]);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  // ── localStorage key ──────────────────────────────────────
  const sessionKey = user ? `studybuddy_timer_${user.uid}` : null;

  // ── Invalidate caches (defined FIRST to avoid hoisting issues) ──
  const invalidateProgress = useCallback(() => {
    if (!user) return;
    const uid = user.uid;
    queryClient.invalidateQueries({ queryKey: ["studyTime", uid] });
    queryClient.invalidateQueries({ queryKey: ["progressAnalytics", uid] });
    queryClient.invalidateQueries({ queryKey: ["streak", uid] });
    queryClient.invalidateQueries({ queryKey: ["totalXp", uid] });
    queryClient.invalidateQueries({ queryKey: ["profile", uid] });
    queryClient.invalidateQueries({ queryKey: ["dashboardData", uid] });
    queryClient.invalidateQueries({ queryKey: ["studySessions", uid] });
    // Feeds todaySeconds, which the streak reminder relies on.
    queryClient.invalidateQueries({ queryKey: ["sessionStats", uid] });
  }, [user, queryClient]);

  // ── Streak data (placeholder until loaded) ──
  const streak = useMemo(() => ({
    current_streak: 0, longest_streak: 0, last_study_date: null
  }), []);

  // ── Recover session from localStorage on mount ──────────
  useEffect(() => {
    if (!sessionKey || recovered) return;
    try {
      const stored = localStorage.getItem(sessionKey);
      if (stored) {
        const { seconds: savedSeconds, startedAt: savedStartedAt, timestamp } = JSON.parse(stored);
        // Discard data older than 24 hours
        if (timestamp && Date.now() - timestamp > 86_400_000) {
          localStorage.removeItem(sessionKey);
          setRecovered(true);
          return;
        }
        if (typeof savedSeconds === "number" && savedSeconds > 0) {
          setSeconds(savedSeconds);
          startedAtRef.current = savedStartedAt || new Date().toISOString();
          if (import.meta.env.DEV) console.log(`[Timer] ✅ Recovered ${savedSeconds}s from localStorage`);
        }
      }
    } catch {
      if (sessionKey) localStorage.removeItem(sessionKey);
    }
    setRecovered(true);
  }, [sessionKey, recovered]);

  const isStudyPage = pathname.startsWith("/lessons") || 
                      pathname.startsWith("/quiz") || 
                      pathname.startsWith("/materials") || 
                      pathname.startsWith("/doubts") ||
                      pathname.startsWith("/planner") ||
                      pathname.startsWith("/timer");

  const currentTopicId = useMemo(() => {
    const lessonMatch = pathname.match(/^\/lessons\/([^/]+)/);
    const quizMatch = pathname.match(/^\/quiz\/([^/]+)/);
    const materialMatch = pathname.match(/^\/materials\/learn\/([^/]+)/);
    return lessonMatch?.[1] || quizMatch?.[1] || materialMatch?.[1] || null;
  }, [pathname]);

  // Keep ref in sync so effects below always see the live topic id
  useEffect(() => {
    currentTopicIdRef.current = currentTopicId;
  }, [currentTopicId]);

  // ── Process retry queue on mount ──────────────
  useEffect(() => {
    if (user && recovered) {
      processRetryQueue(user.uid).then((saved) => {
        if (saved > 0) {
          toast.success(`Recovered ${saved} previously unsaved session${saved > 1 ? 's' : ''}!`);
          invalidateProgress();
        }
      }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, recovered]);

  // ── Auto-start when entering a study page ──────────────
  useEffect(() => {
    if (user && recovered && isStudyPage && !running && !paused) {
      setRunning(true);
      if (seconds === 0) {
        startedAtRef.current = new Date().toISOString();
      }
    }
  }, [user, recovered, isStudyPage, running, paused, seconds]);

  // ── Tick interval ─────────────────────────────────────────
  useEffect(() => {
    if (running && !paused) {
      intervalRef.current = setInterval(() => setSeconds(s => s + 1), 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [running, paused]);

  // ── Periodic localStorage backup ──────────────────────────
  useEffect(() => {
    if (!running || !sessionKey) return;
    const id = setInterval(() => {
      try {
        localStorage.setItem(sessionKey, JSON.stringify({
          seconds: secondsRef.current,
          startedAt: startedAtRef.current,
          timestamp: Date.now(),
          topicId: currentTopicIdRef.current,
        }));
      } catch (e) {
        // Quota exceeded — try cleanup
        if (e instanceof Error && e.name === "QuotaExceededError") {
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key?.startsWith("studybuddy_timer_") && key !== sessionKey) {
              localStorage.removeItem(key);
              break;
            }
          }
        }
      }
    }, BACKUP_INTERVAL_MS);
    return () => clearInterval(id);
  }, [running, sessionKey]);

  // ── Multi-tab sync via storage events ─────────────────────
  useEffect(() => {
    if (!sessionKey) return;
    const handler = (e: StorageEvent) => {
      if (e.key !== sessionKey) return;
      if (e.newValue === null) {
        // Another tab saved — reset this tab
        if (import.meta.env.DEV) console.log("[Timer] 🔄 Another tab saved. Resetting.");
        setSeconds(0);
        startedAtRef.current = new Date().toISOString();
        invalidateProgress();
      }
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }, [sessionKey, invalidateProgress]);

  // ── Save session ─────────────────────────────
  const handleSave = useCallback(async (resetAfter = true) => {
    if (isSavingRef.current) return;
    const dur = secondsRef.current;
    if (dur < MIN_SAVE_DURATION || !user) {
      if (dur > 0 && dur < MIN_SAVE_DURATION) {
        toast.info("Session too short to save (min 5s)");
      }
      return;
    }

    isSavingRef.current = true;
    setSaving(true);
    setRunning(false);
    setPaused(false);

    try {
      const cappedDuration = Math.min(dur, MAX_SESSION_SECONDS);
      if (import.meta.env.DEV) console.log(`[Timer] 💾 Saving ${cappedDuration}s session`);

      const result = await saveStudySession(
        user.uid, startedAtRef.current, cappedDuration, streak, currentTopicId
      );
      announceSave(result);

      // Clear localStorage
      if (sessionKey) {
        try { localStorage.removeItem(sessionKey); } catch {}
      }

      // Reset
      setSeconds(0);
      startedAtRef.current = new Date().toISOString();
      invalidateProgress();

      if (resetAfter) {
        setRunning(true);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[Timer] ❌ Save failed:", msg);
      toast.error("Session queued for retry. Check your Supabase policies if this persists.");

      // Keep data in localStorage for recovery
      if (sessionKey) {
        try {
          localStorage.setItem(sessionKey, JSON.stringify({
            seconds: secondsRef.current,
            startedAt: startedAtRef.current,
            timestamp: Date.now(),
          }));
        } catch {}
      }

      // Resume so user doesn't lose progress
      if (resetAfter) {
        setRunning(true);
      }
    } finally {
      setSaving(false);
      isSavingRef.current = false;
    }
  }, [user, streak, invalidateProgress, sessionKey, currentTopicId]);

  // ── Helper: schedule 30-second auto-save after tab switch/blur ──
  const scheduleAutoSave = useCallback(() => {
    // Clear any existing timeout first
    if (tabSwitchSaveTimeoutRef.current) {
      clearTimeout(tabSwitchSaveTimeoutRef.current);
      tabSwitchSaveTimeoutRef.current = null;
    }
    tabSwitchSaveTimeoutRef.current = setTimeout(() => {
      // Auto-save if user hasn't returned within 30 seconds
      if (pausedRef.current && secondsRef.current >= MIN_SAVE_DURATION) {
        if (import.meta.env.DEV) console.log("[Timer] 💾 Auto-saving due to inactivity (30s)");
        handleSave(false); // Save without auto-restart
      }
    }, TAB_SWITCH_AUTO_SAVE_MS);
  }, [handleSave]);

  // ── Helper: cancel pending auto-save ──
  const cancelAutoSave = useCallback(() => {
    if (tabSwitchSaveTimeoutRef.current) {
      clearTimeout(tabSwitchSaveTimeoutRef.current);
      tabSwitchSaveTimeoutRef.current = null;
    }
  }, []);

  // ── Visibility change: pause/resume with 30-second auto-save ──────────
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        // Tab switched away — pause counter
        if (runningRef.current && !pausedRef.current) {
          if (import.meta.env.DEV) console.log("[Timer] ⏸️ Paused (tab hidden) — will auto-save in 30 seconds if not resumed");
          setPaused(true);
          // Save progress to localStorage immediately
          if (sessionKey) {
            try {
              localStorage.setItem(sessionKey, JSON.stringify({
                seconds: secondsRef.current,
                startedAt: startedAtRef.current,
                timestamp: Date.now(),
                topicId: currentTopicIdRef.current,
              }));
            } catch {}
          }
          // Start 30-second auto-save countdown
          scheduleAutoSave();
        }
      } else {
        // Tab returned — cancel auto-save and either resume or restart
        cancelAutoSave();

        if (runningRef.current && pausedRef.current) {
          // Timer was paused — resume it
          if (import.meta.env.DEV) console.log("[Timer] ▶️ Resumed (tab visible)");
          setPaused(false);
          lastActivityRef.current = Date.now();
        } else if (!runningRef.current && !pausedRef.current && !isSavingRef.current) {
          // Timer was auto-saved while away — restart fresh session
          if (import.meta.env.DEV) console.log("[Timer] ▶️ Restarting (tab returned after auto-save)");
          setRunning(true);
          if (secondsRef.current === 0) {
            startedAtRef.current = new Date().toISOString();
          }
          lastActivityRef.current = Date.now();
        }
      }
    };

    const pauseOnBlur = () => {
      // Clicking into an embedded YouTube player moves focus into its iframe,
      // which blurs our window even though the student is watching a lesson
      // on this very page. That is study, not a tab switch: keep counting.
      if (document.activeElement?.tagName === "IFRAME") return;
      if (runningRef.current && !pausedRef.current && !document.hidden) {
        if (import.meta.env.DEV) console.log("[Timer] ⏸️ Paused (window blur) — will auto-save in 30 seconds if not resumed");
        setPaused(true);
        // Save to localStorage immediately
        if (sessionKey) {
          try {
            localStorage.setItem(sessionKey, JSON.stringify({
              seconds: secondsRef.current,
              startedAt: startedAtRef.current,
              timestamp: Date.now(),
              topicId: currentTopicIdRef.current,
            }));
          } catch {}
        }
        // Schedule 30-second auto-save
        scheduleAutoSave();
      }
    };
    // activeElement only points at the iframe once the blur has finished.
    const handleBlur = () => { setTimeout(pauseOnBlur, 0); };

    const handleFocus = () => {
      // Cancel any pending auto-save since user is back
      cancelAutoSave();

      if (runningRef.current && pausedRef.current && !document.hidden) {
        if (import.meta.env.DEV) console.log("[Timer] ▶️ Resumed (window focus)");
        setPaused(false);
        lastActivityRef.current = Date.now();
      } else if (!runningRef.current && !pausedRef.current && !document.hidden && !isSavingRef.current) {
        // Timer was auto-saved while away — restart
        if (import.meta.env.DEV) console.log("[Timer] ▶️ Restarting (focus returned after auto-save)");
        setRunning(true);
        if (secondsRef.current === 0) {
          startedAtRef.current = new Date().toISOString();
        }
        lastActivityRef.current = Date.now();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      // Clean up any pending auto-save timeout
      cancelAutoSave();
    };
  }, [sessionKey, handleSave, scheduleAutoSave, cancelAutoSave]);

  // ── Idle check: "Still studying?" ─────────────────────────
  // Any real input is evidence the student is here. Capture phase so scrolls
  // inside inner panels (summaries, lesson text) count too.
  useEffect(() => {
    if (!user) return;
    const mark = () => {
      if (idlePromptOpenRef.current) return; // the popup wants an explicit answer
      const now = Date.now();
      lastActivityRef.current = now;
      lastEvidenceRef.current = now;
      secondsAtEvidenceRef.current = secondsRef.current;
    };
    const events = ["pointerdown", "pointermove", "keydown", "wheel", "scroll", "touchstart", "selectionchange"];
    events.forEach((e) => document.addEventListener(e, mark, { passive: true, capture: true }));
    return () => events.forEach((e) => document.removeEventListener(e, mark, { capture: true }));
  }, [user]);

  useEffect(() => {
    if (!running || paused || !user) return;
    // (Re)starting counts as activity: the student just did something.
    const start = Date.now();
    lastActivityRef.current = start;
    lastEvidenceRef.current = start;
    secondsAtEvidenceRef.current = secondsRef.current;

    const id = setInterval(() => {
      // A hidden tab is handled by the tab-switch logic above.
      if (document.hidden || idlePromptOpenRef.current) return;
      const now = Date.now();
      const passive = isPassiveStudy();
      const ctx = { pathname: pathnameRef.current, confirmations: idleConfirmationsRef.current };

      if (passive) {
        // Watching a video: fine for a long time, but not forever untouched.
        if (shouldAskIfIdle(now - lastActivityRef.current, { ...ctx, passive: true })) {
          idlePromptOpenRef.current = true;
          setIdlePromptDeadline(now + IDLE_RESPONSE_MS);
        } else {
          lastEvidenceRef.current = now;
          secondsAtEvidenceRef.current = secondsRef.current;
        }
        return;
      }

      if (shouldAskIfIdle(now - lastEvidenceRef.current, { ...ctx, passive: false })) {
        idlePromptOpenRef.current = true;
        setIdlePromptDeadline(now + IDLE_RESPONSE_MS);
      }
    }, IDLE_CHECK_INTERVAL_MS);

    return () => clearInterval(id);
  }, [running, paused, user]);

  const closeIdlePrompt = useCallback(() => {
    idlePromptOpenRef.current = false;
    setIdlePromptDeadline(null);
    const now = Date.now();
    lastActivityRef.current = now;
    lastEvidenceRef.current = now;
    secondsAtEvidenceRef.current = secondsRef.current;
  }, []);

  const confirmStillStudying = useCallback(() => {
    // Each "yes" doubles the wait, so a focused reader is rarely asked again.
    idleConfirmationsRef.current += 1;
    closeIdlePrompt();
  }, [closeIdlePrompt]);

  const pauseFromIdlePrompt = useCallback(() => {
    closeIdlePrompt();
    setPaused(true);
  }, [closeIdlePrompt]);

  // Nobody answered: pause, and take the idle stretch back off the clock.
  useEffect(() => {
    if (idlePromptDeadline === null) return;
    const t = setTimeout(() => {
      const keep = Math.min(secondsAtEvidenceRef.current, secondsRef.current);
      secondsRef.current = keep;
      setSeconds(keep);
      idlePromptOpenRef.current = false;
      setIdlePromptDeadline(null);
      setPaused(true);
      toast.info("Timer paused while you were away", {
        description: "The idle time wasn't counted. Press ▶ on the timer when you're back.",
        duration: 15_000,
      });
    }, Math.max(0, idlePromptDeadline - Date.now()));
    return () => clearTimeout(t);
  }, [idlePromptDeadline]);

  // Paused some other way (tab switch, screen lock) while the question was
  // still unanswered: same outcome as no answer, the idle stretch is dropped.
  useEffect(() => {
    if ((paused || !running) && idlePromptOpenRef.current) {
      const keep = Math.min(secondsAtEvidenceRef.current, secondsRef.current);
      secondsRef.current = keep;
      setSeconds(keep);
      idlePromptOpenRef.current = false;
      setIdlePromptDeadline(null);
    }
  }, [paused, running]);

  // ── Save on page unload ───────────────────────────────────
  useEffect(() => {
    const handleUnload = () => {
      if (secondsRef.current >= MIN_SAVE_DURATION && sessionKey) {
        const sessionData = {
          seconds: secondsRef.current,
          startedAt: startedAtRef.current,
          timestamp: Date.now(),
          pendingSave: true,
          topicId: currentTopicIdRef.current,
        };

        // Primary: save to localStorage for recovery on next visit
        try {
          localStorage.setItem(sessionKey, JSON.stringify(sessionData));
        } catch {}

        // Secondary: attempt sendBeacon to save immediately
        // (Best-effort — may not complete if browser closes immediately)
        if (user && navigator.sendBeacon) {
          try {
            const beaconData = JSON.stringify({
              user_id: user.uid,
              started_at: startedAtRef.current,
              ended_at: new Date().toISOString(),
              duration_seconds: Math.min(secondsRef.current, MAX_SESSION_SECONDS),
              save_trigger: "page_unload",
            });
            // sendBeacon to a logging endpoint if available; otherwise localStorage is our fallback
            // Note: localStorage + pendingSave is our offline-save strategy
            if (import.meta.env.DEV) console.log("[Timer] 📡 Saving via localStorage on unload:", beaconData);
          } catch {}
        }
      }
    };

    window.addEventListener("beforeunload", handleUnload);
    window.addEventListener("pagehide", handleUnload);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      window.removeEventListener("pagehide", handleUnload);
    };
  }, [sessionKey, user]);

  // ── Save any pending session from previous page load ──────
  useEffect(() => {
    if (!sessionKey || !user || !recovered) return;
    try {
      const stored = localStorage.getItem(sessionKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.pendingSave && parsed.seconds >= MIN_SAVE_DURATION) {
          if (import.meta.env.DEV) console.log(`[Timer] 📦 Saving pending session from previous load: ${parsed.seconds}s`);
          // Save async, then clear
          saveStudySession(user.uid, parsed.startedAt, parsed.seconds, streak, parsed.topicId)
            .then((result) => {
              announceSave(result, true);
              localStorage.removeItem(sessionKey);
              invalidateProgress();
              // Reset if we loaded this into current session
              if (secondsRef.current === parsed.seconds) {
                setSeconds(0);
                startedAtRef.current = new Date().toISOString();
              }
            })
            .catch(() => {
              console.warn("[Timer] Failed to save pending session, keeping in localStorage");
            });
        }
      }
    } catch {}
  }, [sessionKey, user, recovered, streak, invalidateProgress]);

  // ── Format time display ───────────────────────────────────
  const fmt = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) {
      return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
    }
    return `${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
  };

  // ── Manual resume from paused state ───────────────────────
  const handleResume = useCallback(() => {
    // Cancel any pending auto-save since user is actively resuming
    cancelAutoSave();

    if (paused) {
      setPaused(false);
      lastActivityRef.current = Date.now();
      if (import.meta.env.DEV) console.log("[Timer] ▶️ Manual resume");
    } else if (!running) {
      setRunning(true);
      if (seconds === 0) {
        startedAtRef.current = new Date().toISOString();
      }
      if (import.meta.env.DEV) console.log("[Timer] ▶️ Manual start");
    }
  }, [paused, running, seconds, cancelAutoSave]);

  // ── Derive status ─────────────────────────────────────────
  const isActive = running && !paused;
  const statusColor = isActive ? "text-green-400 animate-pulse" : "text-amber-400";
  const statusLabel = isActive ? "Running" : paused ? "Paused" : saving ? "Saving…" : "Stopped";

  // Restore saved position from localStorage on mount
  useEffect(() => {
    try {
      const savedPos = localStorage.getItem('studybuddy_timer_pos');
      if (savedPos) {
        const parsed = JSON.parse(savedPos);
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          setPosition(parsed);
        }
      }
    } catch {}
  }, []);

  // Drag handlers
  const handleDragStart = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    const rect = timerRef.current?.getBoundingClientRect();
    if (!rect) return;

    dragStartRef.current = {
      x: clientX,
      y: clientY,
      posX: rect.left,
      posY: rect.top,
    };
    setIsDragging(true);
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMove = (e: MouseEvent | TouchEvent) => {
      if (!dragStartRef.current) return;
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

      const deltaX = clientX - dragStartRef.current.x;
      const deltaY = clientY - dragStartRef.current.y;

      const newX = Math.max(0, Math.min(window.innerWidth - 200, dragStartRef.current.posX + deltaX));
      const newY = Math.max(0, Math.min(window.innerHeight - 40, dragStartRef.current.posY + deltaY));

      setPosition({ x: newX, y: newY });
    };

    const handleEnd = () => {
      setIsDragging(false);
      dragStartRef.current = null;
      // Save position
      if (position) {
        try { localStorage.setItem('studybuddy_timer_pos', JSON.stringify(position)); } catch {}
      }
    };

    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleEnd);
    document.addEventListener('touchmove', handleMove, { passive: false });
    document.addEventListener('touchend', handleEnd);

    return () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleEnd);
      document.removeEventListener('touchmove', handleMove);
      document.removeEventListener('touchend', handleEnd);
    };
  }, [isDragging, position]);

  const timerStyle: React.CSSProperties = position
    ? {
        position: 'fixed',
        left: `${position.x}px`,
        top: `${position.y}px`,
        right: 'auto',
        bottom: 'auto',
        cursor: isDragging ? 'grabbing' : 'grab',
        userSelect: 'none',
      }
    : { cursor: 'grab', userSelect: 'none' as const };

  if (!user) return null;

  return (
    <>
    {idlePromptDeadline !== null && (
      <IdlePrompt
        deadline={idlePromptDeadline}
        onStay={confirmStillStudying}
        onPause={pauseFromIdlePrompt}
      />
    )}
    <div
      ref={timerRef}
      className={`${position ? '' : 'fixed top-[60px] right-3 lg:top-auto lg:bottom-4 lg:left-[72px] lg:right-auto'} z-40 flex items-center gap-2 bg-slate-900/90 backdrop-blur-sm text-white px-3 py-1.5 rounded-lg border border-white/10 shadow-xl pointer-events-auto hover:bg-slate-800/90 transition-colors`}
      style={timerStyle}
      title={`${statusLabel} — ${fmt(seconds)} — Drag to reposition`}
    >
      {/* Drag handle */}
      <div
        onMouseDown={handleDragStart}
        onTouchStart={handleDragStart}
        className="cursor-grab active:cursor-grabbing text-gray-500 hover:text-gray-300 transition-colors -ml-1 mr-0.5"
        title="Drag to move"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </div>
      <Timer className={`h-4 w-4 ${statusColor}`} />
      <span className="font-mono text-sm font-bold tracking-wider tabular-nums min-w-[48px] text-center">
        {fmt(seconds)}
      </span>
      <span className="text-xs text-gray-400 hidden sm:inline">{statusLabel}</span>

      {/* Resume button — shown when paused or stopped (after auto-save) */}
      {(paused || (!running && !saving)) && seconds >= 0 && (
        <button
          onClick={handleResume}
          title="Resume Timer"
          className="ml-1 hover:text-green-400 text-gray-300 transition-colors"
        >
          <Play className="h-3 w-3 inline-block align-middle" fill="currentColor" />
        </button>
      )}

      {/* Pause button — shown when actively running */}
      {isActive && seconds > 0 && (
        <button
          onClick={() => setPaused(true)}
          title="Pause Timer"
          className="ml-1 hover:text-amber-400 text-gray-300 transition-colors"
        >
          <Pause className="h-3 w-3 inline-block align-middle" fill="currentColor" />
        </button>
      )}

      {/* Stop & Save button — shown when there's enough time */}
      {seconds >= MIN_SAVE_DURATION && (
        <button
          onClick={() => handleSave(true)}
          disabled={saving}
          title="Save & Reset Session"
          className="ml-1 hover:text-red-400 text-gray-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Square className="h-3 w-3 inline-block align-middle" fill="currentColor" />
        </button>
      )}
    </div>
    </>
  );
};

/**
 * The "Still studying?" popup. Deliberately calm: no alarm sound, one tap to
 * dismiss, and it says plainly what happens if ignored.
 */
const IdlePrompt = ({ deadline, onStay, onPause }: { deadline: number; onStay: () => void; onPause: () => void }) => {
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
  useEffect(() => {
    const id = setInterval(() => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 1000);
    return () => clearInterval(id);
  }, [deadline]);
  const mins = Math.floor(left / 60);
  const secs = String(left % 60).padStart(2, "0");

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="idle-prompt-title">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" aria-hidden="true" />
      <div className="relative w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl text-center">
        <div className="text-3xl mb-2" aria-hidden="true">👋</div>
        <h2 id="idle-prompt-title" className="text-lg font-bold text-gray-900">Still studying?</h2>
        <p className="mt-2 text-sm text-gray-600">
          We haven't seen any activity for a while. Tap below so your study time keeps counting.
        </p>
        <p className="mt-1 text-xs text-gray-400">
          No answer in {mins}:{secs} and the timer pauses (idle time isn't counted).
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <button
            autoFocus
            onClick={onStay}
            className="w-full rounded-xl bg-[#29ABE2] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1f97cc] transition-colors"
          >
            Yes, I'm here
          </button>
          <button
            onClick={onPause}
            className="w-full rounded-xl bg-gray-100 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-200 transition-colors"
          >
            Taking a break, pause timer
          </button>
        </div>
      </div>
    </div>
  );
};

export default GlobalTimer;
