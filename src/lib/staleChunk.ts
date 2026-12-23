/**
 * STALE CHUNK RECOVERY AT STARTUP
 * ===============================
 * After a deploy, a page opened from the previous build asks for hashed files
 * that no longer exist, and the app cannot start. Reload once to pick up the
 * current index.html, and only show the failure screen if that does not help.
 *
 * App.tsx does the same for lazy routes. This uses its own key: a successful
 * start clears it, and clearing the route key here would let a route whose file
 * is really broken reload forever.
 */
const KEY = "boot-reloaded";

const LOAD_ERROR =
  /dynamically imported module|importing a module script failed|unable to preload css|'text\/html' is not a valid javascript mime type/i;

/** True when a file failed to load, as opposed to code that threw. */
export function isChunkLoadError(error: unknown): boolean {
  return LOAD_ERROR.test(error instanceof Error ? error.message : String(error ?? ""));
}

/** Reload the page once for a load failure. Returns true if it is reloading. */
export function reloadOnceForStaleChunk(error: unknown): boolean {
  if (!isChunkLoadError(error)) return false;
  try {
    if (sessionStorage.getItem(KEY)) return false;
    sessionStorage.setItem(KEY, "1");
  } catch {
    // Without storage we cannot tell a first attempt from a loop.
    return false;
  }
  window.location.reload();
  return true;
}

/** Call once the app has started, so a later deploy can recover again. */
export function clearBootReload(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked: nothing was recorded */
  }
}
