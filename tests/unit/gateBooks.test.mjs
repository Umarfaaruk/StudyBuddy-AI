/**
 * Unit tests for the GATE book catalog used by the Digital Library search.
 *   node tests/unit/gateBooks.test.mjs
 */
import { parseGateQuery, gateBooksFor, matchDoc, toCuratedItem, readerIdFor, openLibraryQueryFor, isFiction, GATE_BRANCHES } from "../../api/_gateBooks.js";

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}`); }
}

check("non-GATE query is ignored", parseGateQuery("operating systems") === null);
check("'gates of fire' is not GATE", parseGateQuery("gates of fire") === null);

const all = parseGateQuery("GATE");
check("plain GATE covers every branch", all.branches.length === Object.keys(GATE_BRANCHES).length && all.rest === "");
const allBooks = gateBooksFor(all);
check("plain GATE returns the whole catalog (60+ books)", allBooks.length >= 60);
check("no duplicate books", new Set(allBooks.map((b) => b.title + b.author)).size === allBooks.length);

const cse = parseGateQuery("gate cse books");
check("'gate cse books' picks CS + common", cse.branches.join() === "common,cs" && cse.rest === "");
check("CS list has Cormen", gateBooksFor(cse).some((b) => b.author.includes("Cormen")));
check("CS list has no civil books", !gateBooksFor(cse).some((b) => b.branch === "ce"));

check("'GATE Mechanical' picks ME", parseGateQuery("GATE Mechanical").branches.includes("me"));
check("'gate ece' picks EC", parseGateQuery("gate ece").branches.includes("ec"));
check("'gate electrical' picks EE", parseGateQuery("gate electrical").branches.includes("ee"));
check("'gate civil' picks CE", parseGateQuery("gate civil").branches.includes("ce"));
check("'graduate aptitude test in engineering' is GATE", parseGateQuery("graduate aptitude test in engineering")?.rest === "");

const thermo = parseGateQuery("gate thermodynamics");
check("subject word is kept as rest", thermo.rest === "thermodynamics");
const thermoBooks = gateBooksFor(thermo);
check("subject narrows the list", thermoBooks.length > 0 && thermoBooks.every((b) => /thermo/i.test(b.title + b.subject)));
check("unknown subject keeps the full list", gateBooksFor(parseGateQuery("gate previous papers")).length === allBooks.length);

const q = openLibraryQueryFor(gateBooksFor(cse).slice(0, 2));
check("Open Library query uses title + surname", q.includes('title:"Quantitative Aptitude for Competitive Examinations"') && q.includes('author:"aggarwal"'));

const book = { title: "Operating System Concepts", author: "Abraham Silberschatz", subject: "OS", branch: "cs", branchLabel: "CS" };
const docs = [
  { key: "/works/A", title: "Operating System Concepts Essentials", author_name: ["Abraham Silberschatz"], ebook_access: "public", edition_count: 7 },
  { key: "/works/B", title: "Operating System Concepts", author_name: ["Abraham Silberschatz"], ebook_access: "printdisabled", edition_count: 21, cover_i: 1 },
  { key: "/works/C", title: "Operating System Concepts", author_name: ["Someone Else"], ebook_access: "public", edition_count: 99 },
  { key: "/works/D", title: "Operating System Concepts", author_name: ["Abraham Silberschatz"], ebook_access: "borrowable", edition_count: 3 },
];
check("matchDoc prefers a readable exact match by the right author", matchDoc(book, docs)?.key === "/works/A" || matchDoc(book, docs)?.key === "/works/D");
check("matchDoc rejects wrong author", matchDoc(book, [docs[2]]) === null);
check("matchDoc returns null on no docs", matchDoc(book, []) === null);

const item = toCuratedItem(book, docs[3]);
check("curated item is readable when borrowable", item.hasFullText && item.readUrl?.includes("/works/D"));
const bare = toCuratedItem(book, null);
check("curated item without Open Library data still links somewhere", bare.url.startsWith("https://openlibrary.org/search?") && bare.ndliUrl.includes("ndl.iitkgp.ac.in") && bare.curated);

check("reader id prefers the lending copy", readerIdFor({ ebook_access: "borrowable", ia: ["scanA", "scanB"], lending_identifier_s: "scanB" }) === "scanB");
check("reader id falls back to first scan for preview-only books", readerIdFor({ ebook_access: "printdisabled", ia: ["introductiontoal00corm"] }) === "introductiontoal00corm");
check("no reader id without a scan", readerIdFor({ ebook_access: "no_ebook" }) === null && readerIdFor(null) === null);
check("reader id rejects unsafe ids", readerIdFor({ ebook_access: "public", ia: ["../evil?x=1"] }) === null);
check("curated item carries reader id", toCuratedItem(book, { ...docs[3], ia: ["osc0000silb"] }).readerId === "osc0000silb");

check("accented author names still match", matchDoc({ title: "Thermodynamics: An Engineering Approach", author: "Yunus Cengel" }, [{ key: "/works/X", title: "Thermodynamics", author_name: ["Yunus A. Çengel"] }])?.key === "/works/X");
check("fiction is detected", isFiction({ subject: ["Fiction", "Space warfare"] }));
check("textbook is not fiction", !isFiction({ subject: ["Thermodynamics", "Engineering"] }));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
