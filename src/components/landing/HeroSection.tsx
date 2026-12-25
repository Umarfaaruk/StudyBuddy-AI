import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ArrowRight, Bot, Target, TrendingUp, CalendarClock } from "lucide-react";
import { motion } from "framer-motion";
import TextType from "@/components/ui/TextType";
import { useAuth } from "@/contexts/AuthContext";
import { landingCopy } from "@/content/examPrepCopy";
import Spotlight from "@/components/motion/Spotlight";

/**
 * `signedIn` swaps the sign-up/log-in pair for a single "Go to Dashboard".
 * Offering "Sign Up Free" to someone who already has an account is the only
 * genuinely wrong thing about a signed-in visitor reading this page, so fix
 * that rather than hiding the page from them (see src/pages/Index.tsx).
 */
const HeroSection = () => {
  const { user, loading } = useAuth();
  const signedIn = !loading && !!user;

  return (
  <section className="relative min-h-[100svh] md:min-h-0 overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#0F172A] to-[#29ABE2]/10 text-white border-b border-white/[0.06]">
    <Spotlight>
      {/* Decorative backdrop: dotted grid fading out, two drifting glows. */}
      <div aria-hidden className="absolute inset-0 bg-dot-grid [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
      <div aria-hidden className="absolute -top-32 -left-24 h-96 w-96 rounded-full bg-primary/25 blur-3xl animate-blob" />
      <div aria-hidden className="absolute top-1/3 -right-24 h-80 w-80 rounded-full bg-[#29ABE2]/20 blur-3xl animate-blob [animation-delay:5s]" />
    <div className="container relative max-w-7xl mx-auto px-4 py-24 md:py-32 lg:py-40">
      <div className="grid lg:grid-cols-2 gap-16 items-center">
        {/* Left */}
        <div className="space-y-8">
          <div className="inline-flex items-center gap-2 bg-primary/20 border border-primary/30 rounded-full px-4 py-1.5 text-xs font-semibold text-highlight">
            <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
            {landingCopy.eyebrow}
          </div>

          {/* The headline types itself in, so its box has to be the size of the
              FINISHED sentence from the first frame or the page jumps as it
              types. Fixed min-heights used to do that job and guessed high —
              140-180px for two lines that need 80-132px — which left a band of
              dead space under the headline at every width. Instead, an
              invisible copy of the final text reserves exactly the right
              height, and the animated copy is laid over it in the same grid
              cell. Self-correcting: nothing to re-tune if the wording or the
              type scale changes. The trailing "_" matches the cursor, so the
              reserved box also covers the widest frame of the animation. */}
          <h1 className="grid text-4xl md:text-5xl lg:text-6xl font-bold leading-[1.1] tracking-tight text-white">
            <span aria-hidden="true" className="invisible col-start-1 row-start-1">
              {landingCopy.headlineGeneric}_
            </span>
            <span className="col-start-1 row-start-1">
              <TextType
                text={landingCopy.headlineGeneric}
                typingSpeed={75}
                pauseDuration={3000}
                showCursor
                cursorCharacter="_"
                deletingSpeed={50}
                variableSpeed={false}
                cursorBlinkDuration={0.5}
                loop={false}
              />
            </span>
          </h1>

          <p className="text-slate-300 text-lg md:text-xl leading-relaxed max-w-lg">
            {landingCopy.subheadline}
          </p>

          <div className="flex flex-wrap gap-4">
            {signedIn ? (
              <Button className="bg-cta text-white hover:bg-cta/90 font-semibold text-sm h-12 px-7 rounded-xl gap-2 shadow-sm animate-float btn-shine shadow-cta/30 hover:shadow-lg hover:shadow-cta/30 transition-shadow" asChild>
                <Link to="/dashboard">
                  Go to Dashboard
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            ) : (
              <>
                {/* /signup, not /login — a button labelled "Sign Up Free" that
                    lands on the log-in form is the one dead end on the funnel. */}
                <Button className="bg-cta text-white hover:bg-cta/90 font-semibold text-sm h-12 px-7 rounded-xl gap-2 shadow-sm animate-float btn-shine shadow-cta/30 hover:shadow-lg hover:shadow-cta/30 transition-shadow" asChild>
                  <Link to="/signup">
                    Sign Up Free
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                {/* The free diagnostic needs no account, so it is the
                    lowest-commitment way to see the exam-prep product. */}
                <Button variant="outline" className="border-white/10 text-white hover:bg-white/10 hover:text-white font-medium h-12 px-7 rounded-xl gap-2 bg-transparent" asChild>
                  <Link to="/free-test">
                    <Target className="h-4 w-4" />
                    {landingCopy.primaryCta}
                  </Link>
                </Button>
                <Link to="/login" className="self-center text-sm font-medium text-slate-300 hover:text-white underline-offset-4 hover:underline">
                  {landingCopy.secondaryCta}
                </Link>
              </>
            )}
          </div>

          {/* flex-wrap + nowrap on each item so a narrow screen drops a whole
              claim to the next line instead of splitting "No credit / card". */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-sm text-slate-400">
            {landingCopy.trustBadges.map((b) => (
              <span key={b} className="whitespace-nowrap">✓ {b}</span>
            ))}
          </div>
        </div>

        {/* Right - Abstract UI Cards */}
        <div className="relative hidden lg:block">
          <div className="relative w-full h-[500px]">
            {/* Readiness card */}
            <motion.div
              className="absolute top-0 left-8 w-80 bg-white border border-border/80 rounded-2xl p-5 shadow-xl cursor-pointer"
              animate={{ y: [0, -15, 0] }}
              transition={{ repeat: Infinity, duration: 6, ease: "easeInOut" }}
              whileHover={{ scale: 1.05, rotate: -2, zIndex: 50 }}
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <CalendarClock className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">JEE Main readiness</div>
                  <div className="text-xs text-slate-500">42 days to go</div>
                </div>
                <div className="ml-auto text-lg font-bold text-primary">68%</div>
              </div>
              <div className="space-y-3">
                {[
                  ["Mathematics", 81],
                  ["Physics", 72],
                  ["Chemistry", 51],
                ].map(([subject, pct], i) => (
                  <div key={subject as string} className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>{subject}</span><span className="text-slate-900 font-semibold">{pct}%</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <motion.div
                        className="h-full bg-gradient-to-r from-primary to-primary/60 rounded-full"
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 1.2, delay: 0.4 + i * 0.15, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>

            {/* AI tutor card, grounded in the syllabus */}
            <motion.div
              className="absolute top-36 right-0 w-72 bg-white border border-border/80 rounded-2xl p-4 shadow-xl cursor-pointer"
              animate={{ y: [0, -20, 0] }}
              transition={{ repeat: Infinity, duration: 7, delay: 1, ease: "easeInOut" }}
              whileHover={{ scale: 1.05, rotate: 2, zIndex: 50 }}
            >
              <div className="flex items-center gap-2 mb-3">
                <Bot className="h-5 w-5 text-primary" />
                <span className="text-sm font-semibold text-slate-900">AI Tutor</span>
              </div>
              <div className="space-y-2">
                <div className="bg-slate-100 rounded-lg px-3 py-2 text-xs text-slate-600 max-w-[85%]">
                  Why is my answer on moment of inertia wrong?
                </div>
                <div className="bg-primary/10 border border-primary/20 rounded-lg px-3 py-2 text-xs text-slate-800 ml-auto max-w-[92%]">
                  You used I = MR² for a solid disc. For a disc about its axis, I = ½MR²...
                  <div className="mt-1.5 text-[10px] font-semibold text-primary">Source: Rotational Motion · JEE syllabus</div>
                </div>
              </div>
            </motion.div>

            {/* Mock trend card */}
            <motion.div
              className="absolute bottom-8 left-16 w-64 bg-white border border-border/80 rounded-2xl p-4 shadow-xl cursor-pointer"
              animate={{ y: [0, -10, 0] }}
              transition={{ repeat: Infinity, duration: 5, delay: 2, ease: "easeInOut" }}
              whileHover={{ scale: 1.05, rotate: -1, zIndex: 50 }}
            >
              <div className="flex items-center gap-2 mb-3">
                <TrendingUp className="h-5 w-5 text-success" />
                <span className="text-sm font-semibold text-slate-900">Mock test scores</span>
              </div>
              <div className="flex items-end gap-2 h-16">
                {[38, 47, 55, 61, 71].map((h, i) => (
                  <motion.div
                    key={i}
                    className={`flex-1 rounded-t-md ${i === 4 ? "bg-success" : "bg-primary/30"}`}
                    initial={{ height: 0 }}
                    animate={{ height: `${h}%` }}
                    transition={{ duration: 0.8, delay: 0.6 + i * 0.1, ease: "easeOut" }}
                  />
                ))}
              </div>
              <div className="mt-2 text-xs text-slate-600">
                <span className="font-bold text-success">+33 points</span> since your first mock
              </div>
            </motion.div>

            {/* Weak chapter badge */}
            <motion.div
              className="absolute bottom-2 right-8 bg-white border border-border/80 rounded-xl px-4 py-3 shadow-xl flex items-center gap-3 cursor-pointer"
              animate={{ y: [0, -12, 0] }}
              transition={{ repeat: Infinity, duration: 4.5, delay: 1.5, ease: "easeInOut" }}
              whileHover={{ scale: 1.05, rotate: 3, zIndex: 50 }}
            >
              <Target className="h-5 w-5 text-cta animate-pulse" />
              <div>
                <div className="text-sm font-bold text-cta">Fix first: Thermodynamics</div>
                <div className="text-xs text-slate-500">38% mastery · 10-min drill</div>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </div>
    </Spotlight>
  </section>
  );
};

export default HeroSection;
