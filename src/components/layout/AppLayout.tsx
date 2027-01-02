import { Link, useLocation, useMatch } from "react-router-dom";
import { motion } from "framer-motion";
import {
  LayoutDashboard, BookOpen, MessageCircleQuestion, Trophy,
  BarChart3, Upload, Settings, User, Gamepad2, Bot,
  Focus, X, Menu, ShieldCheck, ChevronLeft, ChevronRight,
  Stethoscope, FileText, GraduationCap, Library,
} from "lucide-react";
import { useDeepFocus } from "@/hooks/useDeepFocus";
import GlobalTimer from "@/components/GlobalTimer";
import PageTransition from "@/components/motion/PageTransition";
import StudyBuddyAIChat from "@/components/StudyBuddyAIChat";
import SnapEnhance from "@/components/SnapEnhance";
import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import BrandMark from "@/components/BrandMark";
import { GuardianConsentBanner, GuardianConsentLock } from "@/components/GuardianConsentNotice";
import { useGuardianConsent } from "@/hooks/useGuardianConsent";
import PlanBadge from "@/components/PlanBadge";
import { loadAppSettings } from "@/lib/appSettings";

/**
 * Primary navigation.
 *
 * /diagnostic and /mock were previously reachable ONLY from a Dashboard card
 * (the diagnostic) or from nothing at all (mock tests were linked from no page
 * in the app and could only be reached by typing the URL). Both are core to the
 * exam-prep product, so a student exploring the sidebar would never have found
 * the feature that produces their weak-chapter list or their score trend.
 */
const sidebarLinks = [
  { to: "/dashboard", icon: LayoutDashboard, label: "Home" },
  { to: "/exam-prep", icon: GraduationCap, label: "Exam Prep" },
  { to: "/diagnostic", icon: Stethoscope, label: "Diagnostic" },
  { to: "/mock", icon: FileText, label: "Mock Tests" },
  { to: "/lessons", icon: BookOpen, label: "Academy" },
  { to: "/library", icon: Library, label: "Digital Library" },
  { to: "/tools", icon: Bot, label: "AI Tutor" },
  { to: "/progress", icon: BarChart3, label: "Progress" },
  { to: "/doubts", icon: MessageCircleQuestion, label: "Ask Doubt" },
  { to: "/leaderboard", icon: Trophy, label: "Leaderboard" },
  { to: "/quiz", icon: Gamepad2, label: "Practice Arena" },
];

const librarySidebarLinks = [
  { to: "/materials", icon: Upload, label: "Materials" },
  { to: "/settings", icon: Settings, label: "Settings" },
];

const mobileNavLinks = [
  { to: "/dashboard", icon: LayoutDashboard, label: "Home" },
  { to: "/lessons", icon: BookOpen, label: "Academy" },
  { to: "/exam-prep", icon: GraduationCap, label: "Prep" },
  { to: "/doubts", icon: MessageCircleQuestion, label: "Ask" },
  { to: "/tools", icon: Bot, label: "AI Tutor" },
];

function NavLink({
  to,
  icon: Icon,
  label,
  active,
  onClick,
  collapsed,
}: {
  to: string;
  icon: typeof LayoutDashboard;
  label: string;
  active: boolean;
  onClick?: () => void;
  collapsed?: boolean;
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className={`relative flex items-center ${collapsed ? "justify-center px-2 py-3" : "gap-3 px-4 py-2.5"} rounded-xl text-sm font-medium transition-all duration-200 z-10 ${
        active ? "text-foreground" : "text-white/55 hover:text-white"
      }`}
      title={collapsed ? label : undefined}
    >
      {active && (
        <motion.div
          layoutId="sidebar-active-pill"
          className="absolute inset-0 bg-white rounded-xl shadow-lg shadow-black/10"
          transition={{ type: "spring", stiffness: 400, damping: 32 }}
        />
      )}
      <Icon className={`h-[18px] w-[18px] flex-shrink-0 relative z-10 ${active ? "text-primary" : ""}`} />
      {!collapsed && <span className={`relative z-10 ${active ? "font-semibold" : ""}`}>{label}</span>}
    </Link>
  );
}

const AppLayout = () => {
  const { pathname } = useLocation();
  const { isDeepFocus, disableDeepFocus } = useDeepFocus();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { user } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const newVal = !prev;
      try {
        localStorage.setItem("sidebar_collapsed", String(newVal));
      } catch {}
      return newVal;
    });
  };

  // Warm the tutor/notification settings cache so the AI tutors pick up the
  // student's tone and Socratic preference on their first message.
  useEffect(() => {
    if (user?.uid) void loadAppSettings(user.uid);
  }, [user?.uid]);

  // Always close the mobile drawer when the route changes (covers tapping a link).
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  // While the drawer is open: Escape closes it and the page body is scroll-locked.
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileMenuOpen]);

  // Both the sidebar name and the admin flag come from the one shared profile
  // row (see src/hooks/useProfile.ts). These used to be two more separate
  // queries — ["profile-sidebar"] and ["admin-check"] — for a row ProtectedRoute
  // had already fetched.
  const { data: profile } = useProfile();
  const isAdmin = profile?.role === "admin";
  const consent = useGuardianConsent();

  const displayName = profile?.full_name || user?.displayName || "Student";
  const firstName = displayName.split(" ")[0];

  const isActive = (to: string) =>
    pathname === to || (to !== "/dashboard" && pathname.startsWith(to + "/"));

  /**
   * The admin panel shares this layout, which means it also inherited the
   * student study widgets: a floating "00:00 Stopped" timer pinned bottom-left
   * and an AI-tutor chat bubble bottom-right, both on top of the complaint
   * queue. Nobody triaging bug reports is running a Pomodoro or asking the
   * tutor about projectile motion, and the bubble overlapped the content.
   * The sidebar stays — it is how an admin gets back to the app — but these
   * three student-only widgets sit out on /admin.
   */
  const isAdminRoute = pathname.startsWith("/admin");

  /**
   * AI Tools fits the screen instead of scrolling as a page: its heading and
   * tabs stay put and only the open tool's content scrolls. Everywhere else the
   * page grows with its content. Mobile heights subtract the fixed top header
   * and bottom nav (pt-14 + pb-20 on <main>), Deep Focus its top bar (pt-12).
   */
  const fitsScreen = useMatch("/tools") !== null; // also matches "/tools/"

  if (consent.record && (consent.state.status === "declined" || consent.state.status === "overdue")) {
    return <GuardianConsentLock record={consent.record} state={consent.state} />;
  }

  return (
    <div className="min-h-screen bg-[#0F172A] flex">
      {!isAdminRoute && <GlobalTimer />}

      {/* Desktop Sidebar */}
      {!isDeepFocus && (
        <aside className={`hidden lg:flex flex-col fixed inset-y-0 left-0 z-30 border-r border-white/[0.06] transition-all duration-300 ${sidebarCollapsed ? "w-[76px]" : "w-[272px]"}`}>
          <div className="absolute inset-0 bg-[#0F172A]" />
          <div className="absolute inset-0 bg-gradient-to-b from-primary/[0.08] via-transparent to-transparent pointer-events-none" />

          <div className="relative flex flex-col h-full">
            <div className={`pt-7 pb-5 flex-shrink-0 flex items-center justify-between ${sidebarCollapsed ? "px-2 flex-col gap-4" : "px-6"}`}>
              {sidebarCollapsed ? (
                <Link to="/dashboard" aria-label="StudyBudieai home" className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center font-display font-extrabold text-white text-sm shadow-md">
                  S
                </Link>
              ) : (
                <Link to="/dashboard" className="block">
                  <BrandMark size="sm" onDark />
                </Link>
              )}
              <button
                type="button"
                onClick={toggleSidebar}
                className="text-white/40 hover:text-white p-1 rounded-lg hover:bg-white/[0.06] transition-all"
                title={sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
              >
                {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </button>
            </div>

            {!sidebarCollapsed && (
              <div className="px-6 pb-5 flex-shrink-0">
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.06] border border-white/[0.08]">
                  <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-cta to-cta/80 flex items-center justify-center text-lg font-bold text-white shadow-lg shadow-cta/20">
                    {firstName[0]?.toUpperCase() || "S"}
                  </div>
                  <div className="min-w-0">
                    <p className="text-white/45 text-xs">Welcome back</p>
                    <p className="text-white font-semibold truncate">{firstName}</p>
                  </div>
                </div>
              </div>
            )}

            <nav className={`flex-1 space-y-0.5 overflow-y-auto scrollbar-thin pb-4 ${sidebarCollapsed ? "px-2" : "px-4"}`}>
              {sidebarLinks.map((link) => (
                <NavLink key={link.to} {...link} active={isActive(link.to)} collapsed={sidebarCollapsed} />
              ))}

              <div className="pt-5 pb-2">
                {sidebarCollapsed ? (
                  <div className="h-px bg-white/10 my-1 mx-2" />
                ) : (
                  <span className="px-4 text-[10px] font-bold text-white/25 uppercase tracking-[0.15em]">
                    Library
                  </span>
                )}
              </div>
              {librarySidebarLinks.map((link) => (
                <NavLink key={link.to} {...link} active={isActive(link.to)} collapsed={sidebarCollapsed} />
              ))}

              {isAdmin && (
                <>
                  <div className="pt-5 pb-2">
                    {sidebarCollapsed ? (
                      <div className="h-px bg-white/10 my-1 mx-2" />
                    ) : (
                      <span className="px-4 text-[10px] font-bold text-white/25 uppercase tracking-[0.15em]">
                        Admin
                      </span>
                    )}
                  </div>
                  <NavLink to="/admin" icon={ShieldCheck} label="Admin Panel" active={pathname === "/admin"} collapsed={sidebarCollapsed} />
                </>
              )}
            </nav>

            <div className={`${sidebarCollapsed ? "px-2" : "px-4"} pb-6 flex-shrink-0`}>
              <PlanBadge collapsed={sidebarCollapsed} />
              <Link
                to="/profile"
                className={`flex items-center ${sidebarCollapsed ? "justify-center" : "gap-3 px-4"} py-3 rounded-xl text-sm text-white/50 hover:text-white hover:bg-white/[0.06] transition-all duration-200`}
                title={sidebarCollapsed ? "Profile & account" : undefined}
              >
                <User className="h-4 w-4" />
                {!sidebarCollapsed && <span>Profile & account</span>}
              </Link>
            </div>
          </div>
        </aside>
      )}

      {/* Mobile menu — plain conditional render (NO AnimatePresence). Framer's
          AnimatePresence was hanging its exit and leaving the drawer stuck open;
          plain rendering guarantees React unmounts it the instant the state
          flips to false. CSS handles the entrance. z-[60] sits above the chat FAB. */}
      {!isDeepFocus && mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-[60] flex">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[min(82vw,300px)] bg-[#0F172A] flex flex-col h-full border-r border-white/10 shadow-2xl shadow-black/50">
            <div className="px-4 py-4 flex items-center justify-between border-b border-white/10">
              <BrandMark size="sm" onDark />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="h-11 w-11 -mr-1 flex items-center justify-center rounded-xl text-white/70 hover:text-white hover:bg-white/10 active:bg-white/20 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
              {[...sidebarLinks, ...librarySidebarLinks].map((link) => (
                <NavLink
                  key={link.to}
                  {...link}
                  active={isActive(link.to)}
                  onClick={() => setMobileMenuOpen(false)}
                />
              ))}
              {isAdmin && (
                <NavLink
                  to="/admin"
                  icon={ShieldCheck}
                  label="Admin Panel"
                  active={pathname === "/admin"}
                  onClick={() => setMobileMenuOpen(false)}
                />
              )}
            </nav>
            <div className="px-3 pb-6" onClick={() => setMobileMenuOpen(false)}>
              <PlanBadge />
            </div>
          </aside>
        </div>
      )}

      {/* Deep Focus bar */}
      {isDeepFocus && (
        <div className="fixed top-0 left-0 right-0 z-30 h-12 bg-[#0F172A] border-b border-white/10 flex items-center justify-between px-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Focus className="h-4 w-4 text-primary-on-dark" />
            Deep Focus Mode
          </div>
          <button
            type="button"
            onClick={disableDeepFocus}
            className="flex items-center gap-2 text-xs text-white/60 hover:text-white transition-colors border border-white/20 rounded-lg px-3 py-1.5"
          >
            <X className="h-3.5 w-3.5" />
            Exit Focus
          </button>
        </div>
      )}

      {/* Mobile header */}
      {!isDeepFocus && (
        <div className="lg:hidden fixed top-0 left-0 right-0 z-20 bg-[#0F172A]/95 backdrop-blur-md border-b border-white/10 flex items-center justify-between px-4 h-14">
          <button type="button" onClick={() => setMobileMenuOpen(true)} className="p-2 -ml-1 text-white/60 hover:text-white">
            <Menu className="h-5 w-5" />
          </button>
          <BrandMark size="sm" onDark />
          <Link to="/profile" className="p-2 -mr-1">
            <User className="h-5 w-5 text-white/60" />
          </Link>
        </div>
      )}

      {/* Mobile bottom nav */}
      {!isDeepFocus && (
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0F172A]/95 backdrop-blur-md border-t border-white/10 flex safe-area-pb">
          {mobileNavLinks.map((link) => {
            const active = isActive(link.to);
            return (
              <Link
                key={link.to}
                to={link.to}
                className={`relative flex-1 flex flex-col items-center gap-0.5 py-2 min-h-[56px] justify-center text-[10px] font-medium transition-all duration-200 ${
                  active ? "text-primary-on-dark" : "text-white/40"
                }`}
              >
                <motion.div animate={active ? { scale: 1.1 } : { scale: 1 }} transition={{ duration: 0.2 }}>
                  <link.icon className="h-5 w-5" />
                </motion.div>
                {link.label}
                {active && (
                  <motion.div
                    layoutId="mobile-nav-dot"
                    className="absolute bottom-1 h-1 w-1 rounded-full bg-primary"
                  />
                )}
              </Link>
            );
          })}
        </nav>
      )}

      {/* Main content */}
      <main
        className={`flex-1 min-w-0 transition-all duration-300 ${
          isDeepFocus ? "pt-12 pb-0" : `pt-14 lg:pt-0 ${sidebarCollapsed ? "lg:ml-[76px]" : "lg:ml-[272px]"} pb-20 lg:pb-0`
        }`}
      >
        <div
          className={`${isDeepFocus ? "" : "lg:p-3 lg:h-screen lg:flex lg:flex-col"} ${
            fitsScreen ? (isDeepFocus ? "h-[calc(100dvh-3rem)]" : "h-[calc(100dvh-8.5rem)]") : ""
          }`}
        >
          <div
            className={`${
              isDeepFocus
                ? ""
                : "main-canvas lg:rounded-[1.75rem] lg:flex-1 lg:overflow-y-auto lg:shadow-[0_20px_60px_-15px_rgba(0,0,0,0.35)] lg:ring-1 lg:ring-white/10 scrollbar-thin"
            } ${fitsScreen ? "h-full lg:min-h-0 overflow-y-auto flex flex-col" : ""}`}
          >
            {consent.record && !isDeepFocus && (
              <GuardianConsentBanner record={consent.record} state={consent.state} />
            )}
            <PageTransition fill={fitsScreen} />
          </div>
        </div>
        {!isAdminRoute && <StudyBuddyAIChat />}
        {!isAdminRoute && <SnapEnhance />}
      </main>
    </div>
  );
};

export default AppLayout;
