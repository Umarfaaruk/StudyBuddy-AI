import { createContext, useContext, useEffect, useState, useCallback, useMemo, ReactNode } from "react";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

// FIX Bug 20: clear the study-session retry queue on sign out so one user's
// unsaved sessions are never flushed under another user's id on a shared browser.
import { RETRY_QUEUE_KEY } from "@/lib/studySession";
import { RESET_PATH } from "@/lib/passwordRecovery";
import { redeemPendingAttribution } from "@/lib/referrals";

import { SITE_ORIGIN as CONFIGURED_ORIGIN } from "@/lib/canonicalDomain";

/**
 * Origin used to build every auth redirect URL (email confirmation, Google
 * OAuth callback, password reset).
 *
 * Prefers the configured custom domain so links stay on one origin, but only
 * if VITE_SITE_URL is a well-formed absolute URL — a typo here would send every
 * user who signs in to a dead address, and falling back to the origin they are
 * already browsing is always safe.
 *
 * Whichever origin wins must be listed under Supabase → Authentication → URL
 * Configuration → Redirect URLs, or the provider rejects the callback.
 */
const AUTH_ORIGIN = (() => {
  if (!CONFIGURED_ORIGIN) return window.location.origin;
  try {
    return new URL(CONFIGURED_ORIGIN).origin;
  } catch {
    console.error(
      `Malformed VITE_SITE_URL (${CONFIGURED_ORIGIN}); using ${window.location.origin} for auth redirects.`
    );
    return window.location.origin;
  }
})();

/**
 * AppUser — a thin, provider-agnostic shape.
 * We keep the field name `uid` rather than Supabase's `id` because ~134 call
 * sites across the app already read `user.uid`; renaming buys nothing and
 * touches every page.
 */
export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

interface AuthResult {
  error: Error | null;
  /**
   * Signup only. True when the email already belongs to an account.
   *
   * Supabase deliberately does NOT error in this case — returning "that email
   * is taken" to an unauthenticated caller turns the signup form into an
   * account-existence oracle. It returns a success-shaped response instead, so
   * `error` is null and the caller cannot tell the difference without looking
   * harder. See signUp() for how it is detected.
   */
  alreadyRegistered?: boolean;
}

interface AuthContextType {
  user: AppUser | null;
  loading: boolean;
  signUp: (email: string, password: string, fullName: string, captchaToken?: string) => Promise<AuthResult>;
  signIn: (email: string, password: string, captchaToken?: string) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  sendPasswordReset: (email: string, captchaToken?: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function toAppUser(u: SupabaseUser | null | undefined): AppUser | null {
  if (!u) return null;
  const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
  return {
    uid: u.id,
    email: u.email ?? null,
    displayName: (meta.full_name as string) ?? (meta.name as string) ?? null,
    photoURL: (meta.avatar_url as string) ?? (meta.picture as string) ?? null,
  };
}

/**
 * True when two AppUsers represent the same signed-in user. Used to KEEP the
 * previous object reference across Supabase auth events (token refresh, tab
 * focus, etc.) so `user` identity is stable — otherwise every event produces a
 * new object that re-fires effects and causes redirect loops / refetch storms.
 */
function sameUser(a: AppUser | null, b: AppUser | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.uid === b.uid && a.email === b.email
    && a.displayName === b.displayName && a.photoURL === b.photoURL;
}

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Seed from any persisted session, then subscribe to changes.
    // Keep the previous reference when the user is unchanged, so `user` identity
    // stays stable across token refreshes / focus events (prevents redirect loops).
    const apply = (sbUser: SupabaseUser | null | undefined) => {
      const next = toAppUser(sbUser);
      setUser((prev) => (sameUser(prev, next) ? prev : next));
      setLoading(false);
      // Redeem any referral / institute code captured before signup. Idempotent
      // (UNIQUE on referred_user_id, composite PK on cohort membership), so
      // running it on every auth event is harmless.
      if (next) void redeemPendingAttribution(next.uid);
    };

    // MUST have a rejection handler. getSession() can reject on a network
    // failure, a corrupted stored session, or clock skew — and without a catch
    // `apply()` never runs, so `loading` stays true forever and ProtectedRoute
    // shows its spinner indefinitely. The user is then permanently stuck on a
    // loading screen with no error and no way forward.
    //
    // Treat a failure as "no session": the user lands on /login, which is
    // recoverable, instead of hanging.
    supabase.auth
      .getSession()
      .then(({ data }) => apply(data.session?.user))
      .catch((err) => {
        console.error("[AuthContext] getSession failed:", err);
        apply(null);
      });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => apply(session?.user));

    return () => sub.subscription.unsubscribe();
  }, []);

  const signUp = useCallback(async (email: string, password: string, fullName: string, captchaToken?: string): Promise<AuthResult> => {
    // The DB trigger handle_new_user() creates the profile + streak rows from
    // this metadata, so no client-side profile write is needed.
    // emailRedirectTo sends the "Confirm email" link to /onboarding: confirming
    // establishes the session (detectSessionInUrl) and drops the new user
    // straight into onboarding, which then routes them to the dashboard.
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: `${AUTH_ORIGIN}/onboarding`,
        captchaToken,
      },
    });

    // DETECTING AN EMAIL THAT IS ALREADY REGISTERED
    // =============================================
    // Signing up with an existing address does NOT error. Supabase logs it as
    // `user_repeated_signup`, sends no mail, changes nothing, and hands back a
    // success-shaped response so the form cannot be used to probe which
    // addresses have accounts.
    //
    // The one tell is `identities`: for a genuinely new user it contains the
    // freshly created identity, and for a repeated signup it is an empty
    // array. That is the documented signal, and it is the only one available
    // on the client.
    //
    // Without this check the UI cheerfully says "Account created! …confirm via
    // the email we sent" when nothing was created and no email was sent, which
    // leaves someone waiting indefinitely for a message that is never coming.
    const alreadyRegistered = !error && data?.user?.identities?.length === 0;

    return { error: error ?? null, alreadyRegistered };
  }, []);

  const signIn = useCallback(async (email: string, password: string, captchaToken?: string): Promise<AuthResult> => {
    const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } });
    return { error: error ?? null };
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    // OAuth is a full-page redirect (not a popup). After Google returns, the
    // session is picked up by onAuthStateChange and the user lands on /onboarding.
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${AUTH_ORIGIN}/onboarding`,
        queryParams: { prompt: "select_account" },
      },
    });
    return { error: error ?? null };
  }, []);

  const sendPasswordReset = useCallback(async (email: string, captchaToken?: string): Promise<AuthResult> => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${AUTH_ORIGIN}${RESET_PATH}`,
      captchaToken,
    });
    return { error: error ?? null };
  }, []);

  const signOut = useCallback(async () => {
    try {
      // Clear per-session local data and notepad drafts.
      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith("session_") || key.startsWith("notes_")) {
          localStorage.removeItem(key);
        }
      });
      try { localStorage.removeItem(RETRY_QUEUE_KEY); } catch {}

      await supabase.auth.signOut();
    } catch (error) {
      console.error("Sign out error:", error);
      throw error;
    }
  }, []);

  /**
   * Memoised, and the five functions above are useCallback([]).
   *
   * React compares a context value BY REFERENCE. This was an inline object
   * literal, so a fresh one was built on every AuthProvider render and every
   * consumer re-rendered whether or not anything it read had changed — and
   * useAuth() is consumed in 46 files. The functions were rebuilt each render
   * too, so even a memoised object would have kept changing identity.
   *
   * The dependency list is honest rather than empty: `user` and `loading` are
   * the only values that actually change. Each callback closes over
   * module-level constants only (supabase, AUTH_ORIGIN, RETRY_QUEUE_KEY),
   * never state or props, so [] is correct for them and there is no stale
   * closure to worry about.
   */
  const value = useMemo(
    () => ({ user, loading, signUp, signIn, signInWithGoogle, sendPasswordReset, signOut }),
    [user, loading, signUp, signIn, signInWithGoogle, sendPasswordReset, signOut]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
};
