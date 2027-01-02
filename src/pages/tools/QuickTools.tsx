import { useState } from "react";
// FIX Bug 9: Removed unused `Wrench` import. `Brain` is kept for Content Explorer tab.
import { Youtube, Brain, Bot } from "lucide-react";
import YoutubeSummarizer from "./YoutubeSummarizer";
import ConceptExplorerWorkspace from "./ConceptExplorerWorkspace";
import AITutor from "../materials/AITutor";

type ToolTab = "quicktutor" | "youtube" | "explorer";

const tabs: { id: ToolTab; label: string; icon: any }[] = [
  { id: "quicktutor", label: "AI Tutor", icon: Bot },
  { id: "youtube", label: "YouTube Summarizer", icon: Youtube },
  { id: "explorer", label: "Concept Explorer", icon: Brain },
];

const QuickTools = () => {
  const [activeTab, setActiveTab] = useState<ToolTab>("quicktutor");

  return (
    // Fills the height AppLayout gives this route, so the heading and tabs never
    // scroll away; each tool scrolls inside the panel below them.
    <div className="h-full p-4 md:px-8 md:py-6 max-w-[1600px] mx-auto flex flex-col gap-4 md:gap-5">
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="h-12 w-12 rounded-2xl bg-primary/10 flex items-center justify-center shrink-0 ring-1 ring-primary/10">
            <Bot className="h-6 w-6 text-primary" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-2xl md:text-3xl font-bold text-foreground tracking-tight">
              AI Tools
            </h1>
            <p className="text-muted-foreground text-sm mt-1 hidden sm:block">
              AI study assistants — chat with a tutor, summarize videos, and explore concepts.
            </p>
          </div>
        </div>
      </div>

      <div className="shrink-0 self-start inline-flex p-1 rounded-xl bg-muted/80 border border-border">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                isActive
                  ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className={`h-4 w-4 ${isActive ? "text-primary" : ""}`} />
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.label.split(" ")[0]}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0 rounded-2xl border border-border bg-card/50 shadow-sm overflow-hidden">
        {activeTab === "quicktutor" && (
          <div className="h-full p-2 md:p-6">
            <AITutor hideHeader={true} />
          </div>
        )}
        {activeTab === "youtube" && (
          <div className="h-full overflow-y-auto scrollbar-thin p-4 md:p-8">
            <YoutubeSummarizer />
          </div>
        )}
        {activeTab === "explorer" && (
          <div className="h-full overflow-y-auto scrollbar-thin p-4 md:p-8">
            <ConceptExplorerWorkspace />
          </div>
        )}
      </div>
    </div>
  );
};

export default QuickTools;
