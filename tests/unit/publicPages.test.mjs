/**
 * Unit tests for public pages: unknown addresses must be real 404s, app routes
 * must still open directly, and topic pages must carry real questions.
 *   node tests/unit/publicPages.test.mjs
 */
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";
import { buildSync } from "esbuild";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p) => readFileSync(resolve(ROOT, p), "utf8");
const bundled = buildSync({
  entryPoints: [resolve(ROOT, "src/lib/topicPage.ts")], bundle: true, format: "esm", write: false,
}).outputFiles[0].text;
const { topicPath, topicQuestions, parseTopicData } =
  await import("data:text/javascript;base64," + Buffer.from(bundled).toString("base64"));

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}`); }
}

// ── Every route in App.tsx is either a prerendered page or a rewrite ─────────
const resetPath = read("src/lib/passwordRecovery.ts").match(/RESET_PATH = "([^"]+)"/)[1];
const routes = [...read("src/App.tsx").matchAll(/path="(\/[^"]*)"/g)].map((m) => m[1]).concat(resetPath);
const staticPages = new Set([...read("scripts/generate-seo.mjs").matchAll(/^ {4}path: "([^"]+)"/gm)].map((m) => m[1]));
const { rewrites, trailingSlash } = JSON.parse(read("vercel.json"));
const rewritten = new Set(rewrites.map((r) => r.source));

check("App.tsx routes were found", routes.length > 40);
for (const route of routes) {
  // Topic pages are files; an address with no file is a chapter with no page.
  if (route.startsWith("/learn/")) continue;
  check(`${route} opens directly`, staticPages.has(route) || rewritten.has(route));
}
check("no rewrite for a route that no longer exists", [...rewritten].every((s) => routes.includes(s)));
check("no catch-all rewrite, so unknown addresses are real 404s", ![...rewritten].some((s) => /[(*]/.test(s)));
check("rewrites serve the app shell", rewrites.every((r) => r.destination === "/index.html"));
check("/dashboard/ redirects to /dashboard instead of 404", trailingSlash === false);

const defaults = read("src/lib/documentDefaults.ts");
const shell = read("index.html");
check("default title matches index.html", shell.includes(`<title>${defaults.match(/DEFAULT_TITLE = "([^"]+)"/)[1]}</title>`));
check("default robots matches index.html", shell.includes(`name="robots" content="${defaults.match(/DEFAULT_ROBOTS = "([^"]+)"/)[1]}"`));

// ── Topic page content ───────────────────────────────────────────────────────
check("path is slugged", topicPath("gate-cs", "Operating System", "I/O & DMA") === "/learn/gate-cs/operating-system/i-o-dma");
check("chapter without a subject", topicPath("neet", null, "Optics") === "/learn/neet/general/optics");

const paper = {
  question_text: "Solve this from the official paper: GATE 2026, CS Paper 1, Question 64 (page 46, 2 marks).\nTopic: CPU Scheduling",
  options: [{ id: "a", text: "Option A" }],
  source: "https://gate2027.iitm.ac.in/static/CS1.pdf#page=46",
};
const own = { question_text: "2 + 2 = ?", options: [{ id: "a", text: "3" }, { id: "b", text: "4" }], source: "sample" };
const list = topicQuestions([paper, own]);
check("readable questions come before paper links", list[0].text === "2 + 2 = ?");
check("options are kept", list[0].options.join() === "3,4" && list[0].paperUrl === null);
check("paper link names the question", list[1].text === "GATE 2026, CS Paper 1, Question 64 (page 46, 2 marks)");
check("paper link drops placeholder options", list[1].options.length === 0);
check("paper link goes to the official paper", list[1].paperUrl === paper.source);
check("unofficial link is dropped", topicQuestions([{ ...paper, source: "https://example.com/x.pdf" }])[0].paperUrl === null);
check("at most ten questions", topicQuestions(Array(30).fill(own)).length === 10);

const json = JSON.stringify({ path: "/learn/a/b/c", data: { chapter: "C" } });
check("embedded data is used on its own page", parseTopicData(json, "/learn/a/b/c/")?.chapter === "C");
check("embedded data is ignored on another page", parseTopicData(json, "/learn/a/b/d") === undefined);
check("missing or broken data is ignored", parseTopicData(null, "/x") === undefined && parseTopicData("{", "/x") === undefined);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
