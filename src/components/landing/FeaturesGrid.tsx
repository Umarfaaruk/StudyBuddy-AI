import { Stethoscope, FileText, Bot, Repeat, CalendarDays, Camera } from "lucide-react";
import DecryptedText from "@/components/ui/DecryptedText";
import { MagicBento } from "@/components/ui/MagicBento";

/**
 * Exam-prep features first: these are what the app is now built around
 * (JEE Main, NEET, GATE CS / ECE), and each one maps to a real screen.
 */
const features = [
  {
    icon: Stethoscope,
    title: "Adaptive Diagnostic",
    description: "A 20-question test that adapts as you answer and shows exactly which chapters are costing you marks.",
    label: "Diagnose",
  },
  {
    icon: CalendarDays,
    title: "Plan to Your Exam Date",
    description: "A day-by-day study plan built from your weak chapters and paced to the days you have left.",
    label: "Plan",
  },
  {
    icon: Repeat,
    title: "Spaced Revision",
    description: "Chapters come back for review right before you would forget them, so practice actually sticks.",
    label: "Revise",
  },
  {
    icon: FileText,
    title: "Timed Mock Tests",
    description: "Exam-condition papers with a refresh-proof clock, percentile and a score trend across attempts.",
    label: "Test",
  },
  {
    icon: Bot,
    title: "Syllabus-Grounded AI Tutor",
    description: "Answers cite the official syllabus for your exam instead of generic internet explanations.",
    label: "Learn",
  },
  {
    icon: Camera,
    title: "Snap a Doubt",
    description: "Photograph any question and get a step-by-step solution, saved to your doubt history.",
    label: "Solve",
  },
];

const FeaturesGrid = () => (
  <section id="features" className="py-24 bg-background">
    <div className="container max-w-7xl mx-auto px-4">
      <div className="text-center max-w-2xl mx-auto mb-16">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent mb-4">Core Features</p>
        <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
          Everything you need to crack your exam
        </h2>
        <div className="text-muted-foreground text-lg min-h-[3.5rem]">
          <DecryptedText 
            text="Diagnose, plan, revise and test, all built around the official JEE, NEET and GATE syllabus." 
            animateOn="view" 
            revealDirection="start" 
            sequential 
            useOriginalCharsOnly={false} 
          />
        </div>
      </div>

      <div>
        <MagicBento
          cards={features.map(f => ({ 
            ...f, 
            color: 'hsl(var(--card))'
          }))}
          textAutoHide={true}
          enableStars={true}
          enableSpotlight={true}
          enableBorderGlow={true}
          enableTilt={false}
          enableMagnetism={false}
          clickEffect={true}
          spotlightRadius={400}
          particleCount={12}
          glowColor="29, 78, 216"
          disableAnimations={false}
        />
      </div>
    </div>
  </section>
);

export default FeaturesGrid;
