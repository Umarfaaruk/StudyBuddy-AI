import { BookOpen, Target, TrendingUp } from "lucide-react";

const steps = [
  {
    icon: BookOpen,
    step: "01",
    title: "Diagnose",
    description: "Take the adaptive diagnostic and see which chapters of your syllabus are costing you marks.",
  },
  {
    icon: Target,
    step: "02",
    title: "Practise & Revise",
    description: "Follow a plan paced to your exam date, drill weak chapters and revise before you forget.",
  },
  {
    icon: TrendingUp,
    step: "03",
    title: "Test & Improve",
    description: "Sit timed mock tests, watch your score trend climb, and see your readiness grow.",
  },
];

const StudyLoop = () => (
  <section className="py-24 bg-transparent">
    <div className="container max-w-7xl mx-auto px-4">
      <div className="text-center max-w-2xl mx-auto mb-16">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-on-dark mb-4">The Study Loop</p>
        <h2 className="text-3xl md:text-4xl font-bold text-white tracking-tight">
          A Smarter Way to Prepare.
        </h2>
      </div>

      <div className="grid md:grid-cols-3 gap-8">
        {steps.map((s, i) => (
          <div key={s.step} className="relative text-center">
            {i < steps.length - 1 && (
              <div className="hidden md:block absolute top-12 left-[60%] w-[80%] h-px border-t-2 border-dashed border-white/10" />
            )}
            <div className="h-16 w-16 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-center mx-auto mb-6 shadow-sm">
              <s.icon className="h-7 w-7 text-primary-on-dark" />
            </div>
            <div className="text-xs font-bold text-primary-on-dark mb-2 uppercase tracking-widest">Step {s.step}</div>
            <h3 className="text-xl font-bold text-white mb-2">{s.title}</h3>
            <p className="text-sm text-slate-300 max-w-xs mx-auto leading-relaxed">{s.description}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

export default StudyLoop;
