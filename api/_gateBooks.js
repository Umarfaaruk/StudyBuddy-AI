/**
 * GATE standard book catalog for the Digital Library search
 * =========================================================
 * Open Library is a general catalog, so a search for "GATE" returns novels
 * ("Abaddon's Gate", "Tom Gates", ...) and almost no exam books. Students
 * mean the standard reference textbooks for their branch, so we keep that
 * list here and show it first whenever the query is about GATE.
 *
 * Files starting with "_" are not deployed as Vercel functions.
 */

/** @typedef {{ title: string, author: string, subject: string }} GateBook */

/** @type {Record<string, { label: string, books: GateBook[] }>} */
export const GATE_BRANCHES = {
  common: {
    label: "General Aptitude & Engineering Mathematics",
    books: [
      { title: "Quantitative Aptitude for Competitive Examinations", author: "R.S. Aggarwal", subject: "General Aptitude" },
      { title: "A Modern Approach to Verbal & Non-Verbal Reasoning", author: "R.S. Aggarwal", subject: "General Aptitude" },
      { title: "High School English Grammar and Composition", author: "Wren & Martin", subject: "Verbal Ability" },
      { title: "Higher Engineering Mathematics", author: "B.S. Grewal", subject: "Engineering Mathematics" },
      { title: "Advanced Engineering Mathematics", author: "Erwin Kreyszig", subject: "Engineering Mathematics" },
      { title: "Introduction to Linear Algebra", author: "Gilbert Strang", subject: "Linear Algebra" },
      { title: "A First Course in Probability", author: "Sheldon Ross", subject: "Probability" },
    ],
  },
  cs: {
    label: "Computer Science & IT (CS)",
    books: [
      { title: "Discrete Mathematics and Its Applications", author: "Kenneth Rosen", subject: "Discrete Mathematics" },
      { title: "Digital Logic and Computer Design", author: "M. Morris Mano", subject: "Digital Logic" },
      { title: "Computer Organization", author: "Carl Hamacher", subject: "Computer Organization" },
      { title: "Computer Organization and Design", author: "David Patterson", subject: "Computer Organization" },
      { title: "The C Programming Language", author: "Brian Kernighan", subject: "Programming in C" },
      { title: "Data Structures and Algorithm Analysis in C", author: "Mark Allen Weiss", subject: "Data Structures" },
      { title: "Introduction to Algorithms", author: "Thomas Cormen", subject: "Algorithms" },
      { title: "An Introduction to Formal Languages and Automata", author: "Peter Linz", subject: "Theory of Computation" },
      { title: "Introduction to Automata Theory, Languages, and Computation", author: "John Hopcroft", subject: "Theory of Computation" },
      { title: "Compilers: Principles, Techniques, and Tools", author: "Alfred Aho", subject: "Compiler Design" },
      { title: "Operating System Concepts", author: "Abraham Silberschatz", subject: "Operating Systems" },
      { title: "Database System Concepts", author: "Abraham Silberschatz", subject: "Databases" },
      { title: "Computer Networks", author: "Andrew Tanenbaum", subject: "Computer Networks" },
      { title: "Computer Networking: A Top-Down Approach", author: "James Kurose", subject: "Computer Networks" },
    ],
  },
  ec: {
    label: "Electronics & Communication (ECE)",
    books: [
      { title: "Network Analysis", author: "M.E. Van Valkenburg", subject: "Networks" },
      { title: "Engineering Circuit Analysis", author: "William Hayt", subject: "Networks" },
      { title: "Signals and Systems", author: "Alan Oppenheim", subject: "Signals & Systems" },
      { title: "Solid State Electronic Devices", author: "Ben Streetman", subject: "Electronic Devices" },
      { title: "Electronic Devices and Circuit Theory", author: "Robert Boylestad", subject: "Analog Circuits" },
      { title: "Microelectronic Circuits", author: "Adel Sedra", subject: "Analog Circuits" },
      { title: "Integrated Electronics", author: "Jacob Millman", subject: "Analog Circuits" },
      { title: "Digital Logic and Computer Design", author: "M. Morris Mano", subject: "Digital Circuits" },
      { title: "Control Systems Engineering", author: "I.J. Nagrath", subject: "Control Systems" },
      { title: "Modern Control Engineering", author: "Katsuhiko Ogata", subject: "Control Systems" },
      { title: "Communication Systems", author: "Simon Haykin", subject: "Communications" },
      { title: "Modern Digital and Analog Communication Systems", author: "B.P. Lathi", subject: "Communications" },
      { title: "Elements of Electromagnetics", author: "Matthew Sadiku", subject: "Electromagnetics" },
    ],
  },
  ee: {
    label: "Electrical Engineering (EE)",
    books: [
      { title: "Engineering Circuit Analysis", author: "William Hayt", subject: "Electric Circuits" },
      { title: "Elements of Electromagnetics", author: "Matthew Sadiku", subject: "Electromagnetic Fields" },
      { title: "Signals and Systems", author: "Alan Oppenheim", subject: "Signals & Systems" },
      { title: "Electrical Machinery", author: "P.S. Bimbhra", subject: "Electrical Machines" },
      { title: "Electric Machinery Fundamentals", author: "Stephen Chapman", subject: "Electrical Machines" },
      { title: "Electric Machines", author: "I.J. Nagrath", subject: "Electrical Machines" },
      { title: "Modern Power System Analysis", author: "D.P. Kothari", subject: "Power Systems" },
      { title: "Electrical Power Systems", author: "C.L. Wadhwa", subject: "Power Systems" },
      { title: "Control Systems Engineering", author: "I.J. Nagrath", subject: "Control Systems" },
      { title: "A Course in Electrical and Electronic Measurements and Instrumentation", author: "A.K. Sawhney", subject: "Measurements" },
      { title: "Microelectronic Circuits", author: "Adel Sedra", subject: "Analog & Digital Electronics" },
      { title: "Power Electronics: Circuits, Devices and Applications", author: "Muhammad Rashid", subject: "Power Electronics" },
      { title: "Power Electronics", author: "P.S. Bimbhra", subject: "Power Electronics" },
    ],
  },
  me: {
    label: "Mechanical Engineering (ME)",
    books: [
      { title: "Vector Mechanics for Engineers", author: "Ferdinand Beer", subject: "Engineering Mechanics" },
      { title: "Mechanics of Materials", author: "James Gere", subject: "Strength of Materials" },
      { title: "Strength of Materials", author: "R.K. Rajput", subject: "Strength of Materials" },
      { title: "Theory of Machines", author: "S.S. Rattan", subject: "Theory of Machines" },
      { title: "Design of Machine Elements", author: "V.B. Bhandari", subject: "Machine Design" },
      { title: "Mechanical Engineering Design", author: "Joseph Shigley", subject: "Machine Design" },
      { title: "Fluid Mechanics", author: "Frank White", subject: "Fluid Mechanics" },
      { title: "A Textbook of Fluid Mechanics and Hydraulic Machines", author: "R.K. Bansal", subject: "Fluid Mechanics" },
      { title: "Engineering Thermodynamics", author: "P.K. Nag", subject: "Thermodynamics" },
      { title: "Thermodynamics: An Engineering Approach", author: "Yunus Cengel", subject: "Thermodynamics" },
      { title: "Heat and Mass Transfer", author: "Yunus Cengel", subject: "Heat Transfer" },
      { title: "Manufacturing Technology", author: "P.N. Rao", subject: "Manufacturing" },
      { title: "Manufacturing Engineering and Technology", author: "Serope Kalpakjian", subject: "Manufacturing" },
      { title: "Operations Research: An Introduction", author: "Hamdy Taha", subject: "Industrial Engineering" },
    ],
  },
  ce: {
    label: "Civil Engineering (CE)",
    books: [
      { title: "Mechanics of Materials", author: "James Gere", subject: "Solid Mechanics" },
      { title: "Basic Structural Analysis", author: "C.S. Reddy", subject: "Structural Analysis" },
      { title: "Structural Analysis", author: "S.S. Bhavikatti", subject: "Structural Analysis" },
      { title: "Reinforced Concrete Design", author: "S. Unnikrishna Pillai", subject: "RCC Design" },
      { title: "Design of Steel Structures", author: "N. Subramanian", subject: "Steel Structures" },
      { title: "Soil Mechanics and Foundations", author: "B.C. Punmia", subject: "Geotechnical Engineering" },
      { title: "Basic and Applied Soil Mechanics", author: "Gopal Ranjan", subject: "Geotechnical Engineering" },
      { title: "A Textbook of Fluid Mechanics and Hydraulic Machines", author: "R.K. Bansal", subject: "Fluid Mechanics" },
      { title: "Flow in Open Channels", author: "K. Subramanya", subject: "Open Channel Flow" },
      { title: "Engineering Hydrology", author: "K. Subramanya", subject: "Hydrology" },
      { title: "Environmental Engineering", author: "S.K. Garg", subject: "Environmental Engineering" },
      { title: "Highway Engineering", author: "S.K. Khanna", subject: "Transportation Engineering" },
      { title: "Surveying", author: "B.C. Punmia", subject: "Surveying" },
    ],
  },
};

/** Words that name a branch, matched as whole words after "gate". */
const BRANCH_WORDS = {
  cs: ["cs", "cse", "it", "computer", "computers", "csit"],
  ec: ["ec", "ece", "electronics", "communication", "communications"],
  ee: ["ee", "eee", "electrical"],
  me: ["me", "mech", "mechanical"],
  ce: ["ce", "civil"],
};

const GATE_WORDS = new Set(["gate", "gate2025", "gate2026", "gate2027", "gate2028"]);
const FILLER_WORDS = new Set([
  "book", "books", "textbook", "textbooks", "exam", "exams", "preparation", "prep",
  "for", "the", "of", "and", "reference", "references", "standard", "best", "study",
  "material", "materials", "pdf", "ebook", "ebooks", "notes", "engineering", "branch",
  "syllabus", "all", "free", "2024", "2025", "2026", "2027", "2028",
]);

function words(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // "Çengel" -> "Cengel"
    .toLowerCase()
    .replace(/[^a-z0-9&]+/g, " ")
    .split(" ")
    .filter(Boolean);
}

/**
 * Work out whether a search is about GATE, and for which branch.
 * Returns null when the query is not about GATE.
 *   "gate"                -> { branches: [all], rest: "" }
 *   "gate cse books"      -> { branches: ["common","cs"], rest: "" }
 *   "gate thermodynamics" -> { branches: [all], rest: "thermodynamics" }
 */
export function parseGateQuery(query) {
  const w = words(query);
  if (!w.some((x) => GATE_WORDS.has(x)) && !/graduate aptitude test/i.test(String(query))) {
    return null;
  }
  const branches = [];
  const rest = [];
  for (const x of w) {
    if (GATE_WORDS.has(x) || FILLER_WORDS.has(x)) continue;
    if (["graduate", "aptitude", "test", "in"].includes(x)) continue;
    const branch = Object.keys(BRANCH_WORDS).find((b) => BRANCH_WORDS[b].includes(x));
    if (branch) {
      if (!branches.includes(branch)) branches.push(branch);
      continue;
    }
    rest.push(x);
  }
  const picked = branches.length ? ["common", ...branches] : Object.keys(GATE_BRANCHES);
  return { branches: picked, rest: rest.join(" ") };
}

/**
 * Standard books for a parsed GATE query. A leftover subject word
 * ("thermodynamics", "networks") narrows the list to matching books.
 * Each book appears once even when it is on several branch lists.
 */
export function gateBooksFor(parsed) {
  const seen = new Set();
  const out = [];
  for (const branch of parsed.branches) {
    for (const book of GATE_BRANCHES[branch].books) {
      const id = `${book.title}|${book.author}`.toLowerCase();
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ ...book, branch, branchLabel: GATE_BRANCHES[branch].label });
    }
  }
  if (!parsed.rest) return out;
  const restWords = words(parsed.rest).filter((x) => x.length > 2);
  const narrowed = out.filter((b) => {
    const hay = words(`${b.title} ${b.subject} ${b.author}`).join(" ");
    return restWords.some((x) => hay.includes(x.replace(/s$/, "")));
  });
  // Nothing matched ("gate previous papers"): keep the full list rather
  // than show no books at all.
  return narrowed.length ? narrowed : out;
}

/** True for a doc that is clearly fiction, so it can be dropped from GATE results. */
export function isFiction(doc) {
  const subjects = (doc.subject || []).join(" ").toLowerCase();
  return /\bfiction\b|novel|fantasy|juvenile|romance|thriller|mystery/.test(subjects);
}

function surname(author) {
  const parts = words(author.split("&")[0]).filter((x) => x.length > 1);
  return parts[parts.length - 1] || "";
}

/** Title without its subtitle: Open Library often stores "Compilers" + subtitle apart. */
function mainTitle(title) {
  return title.split(":")[0].trim();
}

/** Solr query that finds all of these books on Open Library in one request. */
export function openLibraryQueryFor(books) {
  return books
    .map((b) => `(title:"${mainTitle(b.title).replace(/"/g, "")}" AND author:"${surname(b.author)}")`)
    .join(" OR ");
}

const ACCESS_RANK = { public: 3, borrowable: 2, printdisabled: 1 };

/**
 * Pick the best Open Library work for a book from a batch of search docs:
 * title must match and the author surname must appear; prefer readable
 * copies, then the work with the most editions.
 */
export function matchDoc(book, docs) {
  const wantTitle = words(mainTitle(book.title)).join(" ");
  const wantAuthor = surname(book.author);
  let best = null;
  let bestScore = -1;
  for (const doc of docs || []) {
    const title = words(doc.title).join(" ");
    if (!title.startsWith(wantTitle) && title !== wantTitle) continue;
    const authors = words((doc.author_name || []).join(" "));
    if (wantAuthor && !authors.includes(wantAuthor)) continue;
    const score = (ACCESS_RANK[doc.ebook_access] || 0) * 1000 + (title === wantTitle ? 500 : 0) + (doc.edition_count || 0);
    if (score > bestScore) {
      best = doc;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Internet Archive scan id for the in-app reader (archive.org/embed/<id>).
 * Public books open in full, borrowable ones in full after a free
 * archive.org borrow, and print-disabled ones as a page preview.
 */
export function readerIdFor(doc) {
  if (!doc) return null;
  const access = doc.ebook_access;
  if (access !== "public" && access !== "borrowable" && access !== "printdisabled") return null;
  const id = doc.lending_identifier_s || (Array.isArray(doc.ia) ? doc.ia[0] : null);
  return typeof id === "string" && /^[A-Za-z0-9._-]{1,120}$/.test(id) ? id : null;
}

/** Build the item shape the Digital Library UI renders. */
export function toCuratedItem(book, doc) {
  const key = doc?.key || "";
  const access = doc?.ebook_access;
  const readable = access === "public" || access === "borrowable";
  const searchUrl = `https://openlibrary.org/search?q=${encodeURIComponent(book.title)}&author=${encodeURIComponent(surname(book.author))}`;
  return {
    id: `gate-${book.branch}-${words(book.title).join("-")}-${surname(book.author)}`,
    title: book.title,
    author: book.author,
    type: readable ? (access === "public" ? "Free eBook" : "Borrowable") : "GATE Standard Book",
    description: book.subject,
    thumbnail: doc?.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : null,
    url: key ? `https://openlibrary.org${key}` : searchUrl,
    readUrl: readable && key ? `https://openlibrary.org${key}?mode=all#editions-list` : null,
    ndliUrl: `https://ndl.iitkgp.ac.in/he_search?q=${encodeURIComponent(book.title)}`,
    year: doc?.first_publish_year ? String(doc.first_publish_year) : null,
    subject: book.subject,
    language: "English",
    pages: doc?.number_of_pages_median || null,
    editions: doc?.edition_count || 0,
    publisher: null,
    hasFullText: readable,
    access: access || "no_ebook",
    readerId: readerIdFor(doc),
    curated: true,
    branch: book.branch,
    branchLabel: book.branchLabel,
  };
}
