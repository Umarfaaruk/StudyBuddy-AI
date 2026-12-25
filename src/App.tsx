import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { NotificationProvider } from "@/contexts/NotificationContext";
import { DeepFocusProvider } from "@/hooks/useDeepFocus";
import ProtectedRoute from "@/components/ProtectedRoute";
import AdminRoute from "@/components/AdminRoute";
import ErrorBoundary from "@/components/ErrorBoundary";
import ScrollToHash from "@/components/ScrollToHash";
import UpgradeProvider from "@/components/UpgradeProvider";
import AppLayout from "./components/layout/AppLayout";

import { openedFromResetLink, RESET_PATH } from "@/lib/passwordRecovery";

import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { MotionConfig } from "framer-motion";

/**
 * Wrap a lazy import so a STALE CHUNK auto-recovers. After a new deploy, the
 * hashed chunk files the currently-open tab references (e.g. QuizPage-abc123.js)
 * are replaced on the server, so navigating to a not-yet-loaded route throws
 * "Failed to fetch dynamically imported module". Instead of crashing, reload
 * once to fetch the fresh index.html + new chunk URLs. A sessionStorage guard
 * prevents an infinite reload loop if the failure is something else.
 */
function lazyWithReload<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(() =>
    factory()
      .then((mod) => {
        sessionStorage.removeItem("chunk-reloaded");
        return mod;
      })
      .catch((err) => {
        if (!sessionStorage.getItem("chunk-reloaded")) {
          sessionStorage.setItem("chunk-reloaded", "1");
          window.location.reload();
          return new Promise<{ default: T }>(() => {}); // hang until reload
        }
        throw err;
      })
  );
}

/* ──────────────────────────────────────────────────────────────────────────
 * ROUTE-LEVEL CODE SPLITTING
 * Eager (in the main bundle): only what's needed for first paint —
 * the landing page, auth pages, and the app shell.
 * Everything else loads on demand, cutting the initial JS bundle ~45%.
 * ────────────────────────────────────────────────────────────────────────── */

// Eager: first-paint critical
import Index from "./pages/Index";
import Login from "./pages/auth/Login";
import Signup from "./pages/auth/Signup";
import NotFound from "./pages/NotFound";

// Lazy: everything behind auth or rarely hit on first visit
const About = lazyWithReload(() => import("./pages/About"));
const Pricing = lazyWithReload(() => import("./pages/Pricing"));
const PrivacyPolicy = lazyWithReload(() => import("./pages/legal/PrivacyPolicy"));
const TermsOfService = lazyWithReload(() => import("./pages/legal/TermsOfService"));
const RefundPolicy = lazyWithReload(() => import("./pages/legal/RefundPolicy"));
const OnboardingFlow = lazyWithReload(() => import("./pages/onboarding/OnboardingFlow"));
const Dashboard = lazyWithReload(() => import("./pages/Dashboard"));
const DoubtInput = lazyWithReload(() => import("./pages/doubts/DoubtInput"));
const AISolution = lazyWithReload(() => import("./pages/doubts/AISolution"));
const DoubtHistory = lazyWithReload(() => import("./pages/doubts/DoubtHistory"));
const DoubtSession = lazyWithReload(() => import("./pages/doubts/DoubtSession"));
const CameraQnA = lazyWithReload(() => import("./pages/doubts/CameraQnA"));
const TopicSelection = lazyWithReload(() => import("./pages/quiz/TopicSelection"));
const QuizPage = lazyWithReload(() => import("./pages/quiz/QuizPage"));
const QuizResults = lazyWithReload(() => import("./pages/quiz/QuizResults"));
const MaterialUpload = lazyWithReload(() => import("./pages/materials/MaterialUpload"));
const DigitalLibraryPage = lazyWithReload(() => import("./pages/library/DigitalLibraryPage"));
const AILearning = lazyWithReload(() => import("./pages/materials/AILearning"));
const AITutor = lazyWithReload(() => import("./pages/materials/AITutor"));
const Flashcards = lazyWithReload(() => import("./pages/materials/Flashcards"));
const StudyPlanner = lazyWithReload(() => import("./pages/materials/StudyPlanner"));
const QuickTools = lazyWithReload(() => import("./pages/tools/QuickTools"));
const ProgressDashboard = lazyWithReload(() => import("./pages/progress/ProgressDashboard"));
const TimerPage = lazyWithReload(() => import("./pages/timer/TimerPage"));
const Leaderboard = lazyWithReload(() => import("./pages/social/Leaderboard"));
const Friends = lazyWithReload(() => import("./pages/social/Friends"));
const Achievements = lazyWithReload(() => import("./pages/social/Achievements"));
const Profile = lazyWithReload(() => import("./pages/Profile"));
const Settings = lazyWithReload(() => import("./pages/Settings"));
const LessonList = lazyWithReload(() => import("./pages/lessons/LessonList"));
const LessonViewer = lazyWithReload(() => import("./pages/lessons/LessonViewer"));
const AdminPanel = lazyWithReload(() => import("./pages/admin/AdminPanel"));
const AdminLogin = lazyWithReload(() => import("./pages/admin/AdminLogin"));
const Feedback = lazyWithReload(() => import("./pages/Feedback"));
const DiagnosticFlow = lazyWithReload(() => import("./pages/diagnostic/DiagnosticFlow"));
const DiagnosticResults = lazyWithReload(() => import("./pages/diagnostic/DiagnosticResults"));
const PracticeSession = lazyWithReload(() => import("./pages/practice/PracticeSession"));
const DynamicOnboarding = lazyWithReload(() => import("./pages/onboarding/DynamicOnboarding"));
const ExamPrep = lazyWithReload(() => import("./pages/ExamPrep"));
const MockTestList = lazyWithReload(() => import("./pages/mock/MockTestList"));
const MockTestSession = lazyWithReload(() => import("./pages/mock/MockTestSession"));
const MockTestResults = lazyWithReload(() => import("./pages/mock/MockTestResults"));
const FreeTest = lazyWithReload(() => import("./pages/public/FreeTest"));
const PublicLeaderboard = lazyWithReload(() => import("./pages/public/PublicLeaderboard"));
const ResetPassword = lazyWithReload(() => import("./pages/auth/ResetPassword"));
const ParentConsent = lazyWithReload(() => import("./pages/public/ParentConsent"));
const TopicPage = lazyWithReload(() => import("./pages/public/TopicPage"));

/**
 * Reset links emailed before /reset-password existed land on /login, and
 * Supabase falls back to the home page for an address it does not allow-list.
 * Once per page load, so the person can still leave the page afterwards.
 */
const ResetLinkRedirect = () => {
  const navigate = useNavigate();
  useEffect(() => {
    if (openedFromResetLink) navigate(RESET_PATH, { replace: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
};

/** Shared loading fallback shown while a route chunk downloads */
const PageLoader = () => (
  <div className="min-h-[50vh] p-8 flex items-center justify-center">
    <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full" />
  </div>
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Dashboard-style data stays fresh for 5 min — avoids refetching
      // (and re-reading the DB) on every back/forward navigation.
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 30,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

// reducedMotion="user": every framer-motion animation in the app honours the
// OS "reduce motion" setting, matching the CSS rule at the end of index.css
// (which only reaches CSS animations, not JS-driven ones).
const App = () => (
  <MotionConfig reducedMotion="user">
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner />
      <BrowserRouter>
        {/* Inside the router so it can read the location; renders nothing. */}
        <ScrollToHash />
        <ResetLinkRedirect />
        <AuthProvider>
          <NotificationProvider>
          <DeepFocusProvider>
            <Suspense fallback={<PageLoader />}>
            <Routes>
              {/* Public */}
              <Route path="/" element={<ErrorBoundary><Index /></ErrorBoundary>} />
              <Route path="/about" element={<ErrorBoundary><About /></ErrorBoundary>} />
              {/* Public and unauthenticated by design: a privacy policy that
                  requires an account to read is not a privacy policy. Both were
                  linked from the footer for a long time while 404ing. */}
              <Route path="/privacy" element={<ErrorBoundary><PrivacyPolicy /></ErrorBoundary>} />
              <Route path="/terms" element={<ErrorBoundary><TermsOfService /></ErrorBoundary>} />
              <Route path="/refunds" element={<ErrorBoundary><RefundPolicy /></ErrorBoundary>} />
              <Route path="/pricing" element={<ErrorBoundary><Pricing /></ErrorBoundary>} />
              <Route path="/login" element={<ErrorBoundary><Login /></ErrorBoundary>} />
              <Route path={RESET_PATH} element={<ErrorBoundary><ResetPassword /></ErrorBoundary>} />
              <Route path="/signup" element={<ErrorBoundary><Signup /></ErrorBoundary>} />
              <Route path="/admin-login" element={<ErrorBoundary><AdminLogin /></ErrorBoundary>} />

              {/* Public growth surfaces (Phase 4). No auth: the whole point of a
                  lead magnet is that it works before anyone signs up. */}
              <Route path="/free-test" element={<ErrorBoundary><FreeTest /></ErrorBoundary>} />
              {/* Opened by a parent or guardian from their email, with no account. */}
              <Route path="/parent-consent" element={<ErrorBoundary><ParentConsent /></ErrorBoundary>} />
              <Route path="/most-improved" element={<ErrorBoundary><PublicLeaderboard /></ErrorBoundary>} />
              {/* SEO topic pages (Phase 4.7). Same URLs are prerendered to
                  static HTML by scripts/generate-seo.mjs; this is what a human
                  sees once the SPA hydrates over that. Path is /learn/... not
                  /practice/... to avoid colliding with the authed practice route. */}
              <Route path="/learn/:trackId/:subjectSlug/:chapterSlug" element={<ErrorBoundary><TopicPage /></ErrorBoundary>} />

              {/* Onboarding. The registry-driven flow is the DEFAULT: it picks
                  questions from the student's exam track and captures
                  exam_track_id + target_exam_date, which the diagnostic,
                  countdown, RAG grounding and mock tests all key off.
                  The legacy 9-stage flow is kept at /onboarding/classic —
                  reachable, unmodified, and a one-line revert if needed. */}
              <Route
                path="/onboarding"
                element={<ProtectedRoute><ErrorBoundary><DynamicOnboarding /></ErrorBoundary></ProtectedRoute>}
              />
              <Route
                path="/onboarding/classic"
                element={<ProtectedRoute><ErrorBoundary><OnboardingFlow /></ErrorBoundary></ProtectedRoute>}
              />
              {/* Old path kept working for anyone mid-flow on a stale tab. */}
              <Route path="/onboarding/flow" element={<Navigate to="/onboarding" replace />} />

              {/* Legacy onboarding routes redirect to new flow */}
              <Route path="/onboarding/profile" element={<Navigate to="/onboarding" replace />} />
              <Route path="/onboarding/goals" element={<Navigate to="/onboarding" replace />} />

              {/* Protected: App screens with sidebar layout */}
              <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
                <Route path="/dashboard" element={<ErrorBoundary><Dashboard /></ErrorBoundary>} />
                <Route path="/exam-prep" element={<ErrorBoundary><ExamPrep /></ErrorBoundary>} />
                <Route path="/lessons" element={<ErrorBoundary><LessonList /></ErrorBoundary>} />
                <Route path="/lessons/:id" element={<ErrorBoundary><LessonViewer /></ErrorBoundary>} />
                <Route path="/doubts" element={<ErrorBoundary><DoubtInput /></ErrorBoundary>} />
                <Route path="/doubts/solution" element={<ErrorBoundary><AISolution /></ErrorBoundary>} />
                <Route path="/doubts/history" element={<ErrorBoundary><DoubtHistory /></ErrorBoundary>} />
                <Route path="/doubts/session/:id" element={<ErrorBoundary><DoubtSession /></ErrorBoundary>} />
                <Route path="/doubts/camera" element={<ErrorBoundary><CameraQnA /></ErrorBoundary>} />
                <Route path="/quiz" element={<ErrorBoundary><TopicSelection /></ErrorBoundary>} />
                <Route path="/quiz/:id" element={<ErrorBoundary><QuizPage /></ErrorBoundary>} />
                <Route path="/quiz/:id/results" element={<ErrorBoundary><QuizResults /></ErrorBoundary>} />
                <Route path="/materials" element={<ErrorBoundary><MaterialUpload /></ErrorBoundary>} />
                <Route path="/library" element={<ErrorBoundary><DigitalLibraryPage /></ErrorBoundary>} />
                <Route path="/materials/learn/:id" element={<ErrorBoundary><AILearning /></ErrorBoundary>} />
                <Route path="/materials/tutor" element={<ErrorBoundary><AITutor /></ErrorBoundary>} />
                <Route path="/materials/flashcards" element={<ErrorBoundary><Flashcards /></ErrorBoundary>} />

                {/* Study Planner — standalone and materials-based */}
                <Route path="/planner" element={<ErrorBoundary><StudyPlanner /></ErrorBoundary>} />
                <Route path="/materials/planner" element={<ErrorBoundary><StudyPlanner /></ErrorBoundary>} />

                {/* Quick Tools */}
                <Route path="/tools" element={<ErrorBoundary><QuickTools /></ErrorBoundary>} />

                {/* Diagnostic (Phase 2.1) — inside AppLayout so the student
                    keeps their normal navigation while taking it. */}
                <Route path="/diagnostic" element={<ErrorBoundary><DiagnosticFlow /></ErrorBoundary>} />
                <Route path="/diagnostic/results" element={<ErrorBoundary><DiagnosticResults /></ErrorBoundary>} />
                {/* Bank-backed drill for one syllabus concept — the action the
                    review queue points at (Phase 2.2). */}
                <Route path="/practice/:nodeId" element={<ErrorBoundary><PracticeSession /></ErrorBoundary>} />

                {/* Mock tests (Phase 3.1). :testId/results is declared BEFORE
                    :testId so the literal segment is not swallowed by the param. */}
                <Route path="/mock" element={<ErrorBoundary><MockTestList /></ErrorBoundary>} />
                <Route path="/mock/:testId/results" element={<ErrorBoundary><MockTestResults /></ErrorBoundary>} />
                <Route path="/mock/:testId" element={<ErrorBoundary><MockTestSession /></ErrorBoundary>} />

                <Route path="/progress" element={<ErrorBoundary><ProgressDashboard /></ErrorBoundary>} />
                <Route path="/timer" element={<ErrorBoundary><TimerPage /></ErrorBoundary>} />
                <Route path="/leaderboard" element={<ErrorBoundary><Leaderboard /></ErrorBoundary>} />
                <Route path="/friends" element={<ErrorBoundary><Friends /></ErrorBoundary>} />
                <Route path="/achievements" element={<ErrorBoundary><Achievements /></ErrorBoundary>} />
                <Route path="/profile" element={<ErrorBoundary><Profile /></ErrorBoundary>} />
                <Route path="/settings" element={<ErrorBoundary><Settings /></ErrorBoundary>} />
                <Route path="/feedback" element={<ErrorBoundary><Feedback /></ErrorBoundary>} />
                <Route path="/admin" element={<AdminRoute><ErrorBoundary><AdminPanel /></ErrorBoundary></AdminRoute>} />
              </Route>

              <Route path="*" element={<ErrorBoundary><NotFound /></ErrorBoundary>} />
            </Routes>
            </Suspense>
            {/* One upgrade modal for the whole app; opened via requestUpgrade(). */}
            <UpgradeProvider />
          </DeepFocusProvider>
          </NotificationProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
  </MotionConfig>
);

export default App;
