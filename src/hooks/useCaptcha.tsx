/**
 * CLOUDFLARE TURNSTILE (bot check on the auth forms)
 * ==================================================
 * Supabase verifies the token itself, once CAPTCHA protection is switched on in
 * its dashboard. It then demands a token for EVERY password sign-in, signup and
 * reset email, so each form that makes one of those calls uses this hook.
 *
 * Without VITE_TURNSTILE_SITE_KEY nothing renders and no token is sent. Rollout
 * order matters: site key and deploy first, Supabase switch second. The other
 * way round, nobody can log in.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() || "";
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
}
const api = () => (window as unknown as { turnstile?: TurnstileApi }).turnstile;

let script: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (api()) return Promise.resolve();
  if (script) return script;
  script = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      script = null;
      s.remove();
      reject(new Error("Turnstile failed to load"));
    };
    document.head.appendChild(s);
  });
  return script;
}

export interface Captcha {
  /** Place inside the form. Null when no site key is configured. */
  widget: ReactNode;
  /** False while a required check has not been passed yet. */
  ready: boolean;
  token: string | undefined;
  /** Tokens are single use: call after every auth request, whatever its result. */
  reset: () => void;
}

export function useCaptcha(action: string, theme: "auto" | "light" | "dark" = "auto"): Captcha {
  // State, not a ref: the form may mount later than the hook (a Settings tab).
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const widgetId = useRef<string | null>(null);
  const [token, setToken] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!SITE_KEY || !box) return;
    let cancelled = false;
    loadScript()
      .then(() => {
        const t = api();
        if (cancelled || !t) return;
        widgetId.current = t.render(box, {
          sitekey: SITE_KEY,
          action,
          theme,
          size: "flexible",
          callback: (value: string) => { setToken(value); setFailed(false); },
          "expired-callback": () => setToken(undefined),
          "error-callback": () => { setToken(undefined); setFailed(true); return true; },
        });
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (widgetId.current) api()?.remove(widgetId.current);
      widgetId.current = null;
      setToken(undefined);
    };
  }, [box, action, theme]);

  const reset = useCallback(() => {
    setToken(undefined);
    if (widgetId.current) api()?.reset(widgetId.current);
  }, []);

  return {
    widget: SITE_KEY ? (
      <div className="space-y-1.5">
        <div ref={setBox} className="min-h-[65px]" />
        {failed && (
          <p role="alert" className="text-xs text-destructive">
            The security check could not load. Turn off any ad blocker for this site, check your
            connection, and refresh the page.
          </p>
        )}
      </div>
    ) : null,
    ready: !SITE_KEY || !!token,
    token,
    reset,
  };
}
