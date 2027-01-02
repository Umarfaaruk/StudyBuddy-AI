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
    // scroll away; each tool scrolls inside the panel below them. The panel runs
    // edge to edge and the heading shares a row with the tabs, so nearly all of
    // the height goes to the content.
    <div className="h-full flex flex-col">
      <div className="shrink-0 flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-5 px-4 md:px-6 py-2">
        <h1 className="flex items-center gap-2 font-display text-xl font-bold text-foreground tracking-tight whitespace-nowrap">
          <Bot className="h-5 w-5 text-primary" /> AI Tools
        </h1>

        <div className="self-start inline-flex p-1 rounded-xl bg-muted/80 border border-border">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3 md:px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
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
      </div>

      <div className="flex-1 min-h-0 border-t border-border bg-card/50 overflow-hidden">
        {activeTab === "quicktutor" && (
          <AITutor hideHeader={true} />
        )}
        {activeTab === "youtube" && (
          <div className="h-full overflow-y-auto scrollbar-thin p-3 md:p-5">
            <YoutubeSummarizer />
          </div>
        )}
        {activeTab === "explorer" && (
          <div className="h-full overflow-y-auto scrollbar-thin p-3 md:p-5">
            <ConceptExplorerWorkspace />
          </div>
        )}
      </div>
    </div>
  );
};

export default QuickTools;
