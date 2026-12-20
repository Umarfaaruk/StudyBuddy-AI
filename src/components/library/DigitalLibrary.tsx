import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Loader2, Search, Library, BookOpenCheck, BookOpen, ExternalLink, GraduationCap, Info } from "lucide-react";
import { isEntertainmentQuery, showStudyOnlyWarning } from "@/lib/studyGuard";
import { getAuthHeaders } from "@/lib/authHeaders";

// ── NDLI / Open Library Search Component ──────────────────────────
interface NDLIItem {
  id: string;
  title: string;
  author: string;
  type: string;
  description: string;
  thumbnail: string | null;
  url: string;
  readUrl: string | null;
  year: string | null;
  subject: string | null;
  language: string;
  pages: number | null;
  editions: number;
  publisher: string | null;
  hasFullText: boolean;
  /** Set on books from our standard GATE catalog (api/_gateBooks.js). */
  curated?: boolean;
  branchLabel?: string;
  ndliUrl?: string;
  /** Open Library access level: public, borrowable, printdisabled or no_ebook. */
  access?: string;
  /** Internet Archive scan id; when set the book opens in the in-app reader. */
  readerId?: string | null;
}

interface NDLILinks {
  schoolSearch: string;
  higherEdSearch: string;
  researchSearch: string;
}

/** What the in-app reader can show for a book. */
function readerMode(item: NDLIItem): { label: string; note: string } | null {
  if (!item.readerId) return null;
  if (item.access === "public") return { label: "Read Free", note: "Full book, free to read." };
  if (item.access === "borrowable") {
    return { label: "Read", note: "You can read the first pages here. To read the whole book, borrow it free with an Internet Archive account (use the menu inside the reader)." };
  }
  return { label: "Preview", note: "This book is still under copyright, so only some pages are shown. Use the NDLI link for more." };
}

const BookReaderDialog = ({ item, onClose }: { item: NDLIItem | null; onClose: () => void }) => {
  const mode = item ? readerMode(item) : null;
  return (
    <Dialog open={!!item} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl w-[calc(100%-1rem)] h-[90vh] p-0 gap-0 flex flex-col overflow-hidden">
        {item && (
          <>
            <div className="px-4 py-3 pr-12 border-b border-border">
              <DialogTitle className="text-sm font-semibold line-clamp-1">{item.title}</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground line-clamp-1">
                {item.author}{mode ? ` · ${mode.note}` : ""}
              </DialogDescription>
            </div>
            {item.readerId ? (
              <iframe
                key={item.readerId}
                src={`https://archive.org/embed/${encodeURIComponent(item.readerId)}`}
                title={`Read ${item.title}`}
                className="flex-1 w-full bg-black"
                allow="fullscreen"
                allowFullScreen
                referrerPolicy="no-referrer-when-downgrade"
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 p-6">
                <Info className="h-8 w-8 text-muted-foreground opacity-50" />
                <p className="text-sm text-muted-foreground max-w-md">
                  No free digital copy of this book is available yet. You can look for it on NDLI or Open Library.
                </p>
                <div className="flex gap-2">
                  {item.ndliUrl && (
                    <a href={item.ndliUrl} target="_blank" rel="noopener noreferrer">
                      <Button variant="outline" size="sm" className="gap-1 text-xs"><Library className="h-3 w-3" /> NDLI</Button>
                    </a>
                  )}
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    <Button variant="outline" size="sm" className="gap-1 text-xs"><ExternalLink className="h-3 w-3" /> Open Library</Button>
                  </a>
                </div>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

const LibraryBookCard = ({ item, onRead }: { item: NDLIItem; onRead: (item: NDLIItem) => void }) => (
    <div
      className="bg-muted/30 border border-border rounded-xl p-4 hover:border-primary/40 hover:shadow-sm transition-all group flex gap-3"
    >
      {item.thumbnail ? (
        <img src={item.thumbnail} alt="" className="h-20 w-14 rounded object-cover flex-shrink-0 bg-muted shadow-sm" />
      ) : (
        <div className="h-20 w-14 rounded bg-primary/10 flex items-center justify-center flex-shrink-0">
          <BookOpenCheck className="h-5 w-5 text-primary" />
        </div>
      )}
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="text-sm font-medium text-foreground line-clamp-2 group-hover:text-primary transition-colors">{item.title}</div>
        <div className="text-xs text-muted-foreground">
          {item.author}{item.year ? ` · ${item.year}` : ""}
        </div>
        {item.subject && <div className="text-[10px] text-muted-foreground line-clamp-1">{item.subject}</div>}
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${item.hasFullText
            ? "bg-green-500/10 text-green-600"
            : "bg-muted text-muted-foreground"
            }`}>
            {item.type}
          </span>
          {item.pages && (
            <span className="text-[10px] text-muted-foreground">{item.pages} pages</span>
          )}
          {item.editions > 1 && (
            <span className="text-[10px] text-muted-foreground">{item.editions} editions</span>
          )}
        </div>
        <div className="flex items-center gap-2 pt-1">
          {readerMode(item) ? (
            <Button
              size="sm"
              onClick={() => onRead(item)}
              className={`h-7 text-[11px] gap-1 text-white ${item.access === "printdisabled" ? "bg-primary hover:bg-primary/90" : "bg-green-600 hover:bg-green-700"}`}
            >
              <BookOpen className="h-3 w-3" /> {readerMode(item)!.label}
            </Button>
          ) : null}
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
            <ExternalLink className="h-3 w-3" /> Details
          </a>
          {item.ndliUrl && (
            <a href={item.ndliUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
              <Library className="h-3 w-3" /> NDLI
            </a>
          )}
        </div>
      </div>
    </div>
);

export const DigitalLibrary = () => {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<"all" | "ebook" | "notebook">("all");
  const [results, setResults] = useState<NDLIItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [ndliLinks, setNdliLinks] = useState<NDLILinks | null>(null);
  const [fallbackMsg, setFallbackMsg] = useState<string | null>(null);
  const [reading, setReading] = useState<NDLIItem | null>(null);

  const handleSearch = async () => {
    if (!query.trim() || query.trim().length < 2) return;
    // Checked here too, so the offline fallback below never links out an
    // entertainment search.
    if (isEntertainmentQuery(query)) {
      setSearched(true);
      setResults([]);
      setNdliLinks(null);
      setFallbackMsg("StudyBudieai only searches for education and knowledge material.");
      showStudyOnlyWarning();
      return;
    }
    setLoading(true);
    setSearched(true);
    setFallbackMsg(null);

    try {
      const resp = await fetch(`/api/ndli?q=${encodeURIComponent(query.trim())}&type=${type}&page=1`, {
        headers: await getAuthHeaders(),
      });
      const data = await resp.json();

      if (data.blocked) {
        setResults([]);
        setNdliLinks(null);
        setFallbackMsg(data.message);
        showStudyOnlyWarning();
        return;
      }

      setResults(data.items || []);
      setNdliLinks(data.ndliLinks || null);
      if (data.fallback) {
        setFallbackMsg(data.message || "Search temporarily unavailable.");
      }
    } catch {
      setResults([]);
      setFallbackMsg("Search failed. Please try again.");
      setNdliLinks({
        schoolSearch: `https://ndl.iitkgp.ac.in/se_search?q=${encodeURIComponent(query.trim())}`,
        higherEdSearch: `https://ndl.iitkgp.ac.in/he_search?q=${encodeURIComponent(query.trim())}`,
        researchSearch: `https://ndl.iitkgp.ac.in/re_search?q=${encodeURIComponent(query.trim())}`,
      });
    } finally {
      setLoading(false);
    }
  };

  const curatedResults = results.filter((item) => item.curated);
  const otherResults = results.filter((item) => !item.curated);
  const curatedGroups = Object.entries(
    curatedResults.reduce<Record<string, NDLIItem[]>>((acc, item) => {
      const label = item.branchLabel || "GATE";
      (acc[label] ||= []).push(item);
      return acc;
    }, {}),
  );

  return (
    <div className="bg-card border border-border rounded-xl p-5 md:p-6 space-y-5">
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
          <Library className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-foreground">Digital Library</h2>
          <p className="text-xs text-muted-foreground">Search books from Open Library & NDLI and read them right here in StudyBudieai</p>
        </div>
      </div>

      {/* Search bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search eBooks, textbooks, journals…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            className="pl-10 h-10"
          />
        </div>
        <div className="flex gap-2">
          {(["all", "ebook"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setType(t)}
              className={`px-3 py-2 rounded-lg text-xs font-medium border whitespace-nowrap transition-colors capitalize ${type === t
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card border-border text-foreground hover:border-primary/40"
                }`}
            >
              {t === "all" ? "All Books" : "Free eBooks"}
            </button>
          ))}
          <Button onClick={handleSearch} disabled={loading || !query.trim()} className="gap-2 flex-shrink-0">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            Search
          </Button>
        </div>
      </div>

      {/* Results */}
      {searched && (
        <div className="space-y-4">
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : results.length > 0 ? (
            <>
              <p className="text-xs text-muted-foreground">{results.length} books found</p>
              {curatedResults.length > 0 && (
                <div className="space-y-3">
                  <div>
                    <div className="text-sm font-semibold text-foreground flex items-center gap-2">
                      <GraduationCap className="h-4 w-4 text-primary" />
                      Standard GATE books ({curatedResults.length})
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      The reference textbooks toppers use, by branch. Add your branch to narrow it, e.g. "GATE CSE" or "GATE mechanical".
                    </p>
                  </div>
                  {curatedGroups.map(([label, items]) => (
                    <div key={label} className="space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
                      <div className="grid sm:grid-cols-2 gap-3">
                        {items.map((item) => <LibraryBookCard key={item.id} item={item} onRead={setReading} />)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {otherResults.length > 0 && (
                <div className="space-y-2">
                  {curatedResults.length > 0 && (
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">More from Open Library</div>
                  )}
                  <div className="grid sm:grid-cols-2 gap-3">
                    {otherResults.map((item) => <LibraryBookCard key={item.id} item={item} onRead={setReading} />)}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="text-center py-8">
              <Library className="h-8 w-8 text-muted-foreground mx-auto mb-3 opacity-40" />
              <p className="text-sm text-muted-foreground">No results found for "{query}"</p>
            </div>
          )}

          {/* Fallback message */}
          {fallbackMsg && (
            <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg px-4 py-3 text-sm text-amber-600">
              {fallbackMsg}
            </div>
          )}

          {/* NDLI Supplementary Links */}
          {ndliLinks && (
            <div className="bg-primary/5 border border-primary/20 rounded-xl p-4 space-y-3">
              <div>
                <div className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Library className="h-4 w-4 text-primary" />
                  Also search on NDLI (National Digital Library of India)
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Access Indian academic resources, textbooks, and research papers
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={ndliLinks.schoolSearch} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" size="sm" className="gap-2 text-xs h-8">
                    <ExternalLink className="h-3 w-3" /> School Education
                  </Button>
                </a>
                <a href={ndliLinks.higherEdSearch} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" size="sm" className="gap-2 text-xs h-8">
                    <ExternalLink className="h-3 w-3" /> Higher Education
                  </Button>
                </a>
                <a href={ndliLinks.researchSearch} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" size="sm" className="gap-2 text-xs h-8">
                    <ExternalLink className="h-3 w-3" /> Research Papers
                  </Button>
                </a>
              </div>
            </div>
          )}
        </div>
      )}
      <BookReaderDialog item={reading} onClose={() => setReading(null)} />
    </div>
  );
};

export default DigitalLibrary;
