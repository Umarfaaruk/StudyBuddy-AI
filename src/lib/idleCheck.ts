/**
 * "Are you still studying?" check for the study timer.
 *
 * The goal is to stop counting time (and XP) for an empty chair without
 * nagging a student who is genuinely studying. So:
 *
 *   • It only asks after a LONG stretch with no mouse, key, touch, scroll
 *     or text selection at all: 20 minutes on normal study pages.
 *   • Passive study gets much longer: a playing video/audio, or focus inside
 *     an embedded YouTube player (clicks there never reach our page), waits
 *     90 minutes; the focus timer page, where a student may be working from
 *     a book, waits 50 minutes.
 *   • Each "Yes, I'm here" doubles the wait for the rest of the session
 *     (up to 2 hours), so a focused reader is asked at most once or twice.
 *   • Never during a mock test or diagnostic: those have their own clocks and
 *     must not be interrupted.
 *   • If nobody answers within 2 minutes, the timer pauses and the idle
 *     stretch is NOT counted. Nothing is lost: the time before it is saved.
 *
 * Pure functions here; the popup lives in GlobalTimer.
 */

export const IDLE_BASE_MS = 20 * 60 * 1000;
export const IDLE_TIMER_PAGE_MS = 50 * 60 * 1000;
export const IDLE_PASSIVE_MS = 90 * 60 * 1000;
export const IDLE_MAX_MS = 120 * 60 * 1000;
/** How long the popup waits for an answer before pausing the timer. */
export const IDLE_RESPONSE_MS = 2 * 60 * 1000;

export interface IdleContext {
  pathname: string;
  /** Video/audio playing, or focus is inside an embedded player. */
  passive: boolean;
  /** "Yes, I'm here" answers so far this session. */
  confirmations: number;
}

/** Pages where the popup must never appear. */
export function idleCheckSuppressed(pathname: string): boolean {
  return pathname.startsWith("/mock") || pathname.startsWith("/diagnostic") || pathname.startsWith("/free-test");
}

/** Milliseconds of no activity before asking. */
export function idleThresholdMs(ctx: IdleContext): number {
  let base = IDLE_BASE_MS;
  if (ctx.pathname.startsWith("/timer")) base = IDLE_TIMER_PAGE_MS;
  if (ctx.passive) base = Math.max(base, IDLE_PASSIVE_MS);
  const factor = 2 ** Math.max(0, Math.min(3, ctx.confirmations));
  return Math.min(IDLE_MAX_MS, base * factor);
}

export function shouldAskIfIdle(idleMs: number, ctx: IdleContext): boolean {
  if (idleCheckSuppressed(ctx.pathname)) return false;
  return idleMs >= idleThresholdMs(ctx);
}

/**
 * True while the student is consuming something passive on the page: a
 * playing <video>/<audio>, or focus inside an iframe (the YouTube player).
 * Browser-only; returns false outside the DOM.
 */
export function isPassiveStudy(doc: Document | undefined = typeof document !== "undefined" ? document : undefined): boolean {
  if (!doc) return false;
  if (doc.activeElement?.tagName === "IFRAME") return true;
  const media = doc.querySelectorAll("video, audio");
  for (const el of Array.from(media)) {
    const m = el as HTMLMediaElement;
    if (!m.paused && !m.ended) return true;
  }
  return false;
}
