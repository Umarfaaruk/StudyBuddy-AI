/**
 * Unit tests for small pure helpers behind the pages: timer statistics, course
 * completion, quiz validation, chat history, long-text splitting, shuffling.
 *   node tests/unit/appLogic.test.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { pathToFileURL, fileURLToPath } from "url";
import { dirname, resolve } from "path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { transformSync } = await import(pathToFileURL(`${ROOT}/node_modules/esbuild/lib/main.js`).href);
const OUT = `${ROOT}/node_modules/.cache/applogictest`;
mkdirSync(OUT, { recursive: true });
async function load(name) {
  const js = transformSync(readFileSync(`${ROOT}/src/lib/${name}.ts`, "utf8"), { loader: "ts", format: "esm" }).code
    .replace(/from "\.\/(\w+)"/g, 'from "./$1.mjs"');
  writeFileSync(`${OUT}/${name}.mjs`, js);
  return import(pathToFileURL(`${OUT}/${name}.mjs`).href);
}

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}`); }
}

await load("xpRules"); // analytics imports it
const { studyMetrics } = await load("analytics");
const { lessonCompletion } = await load("lessonCompletion");
const { validQuizQuestions } = await load("quizQuestions");
const { recentTurns } = await load("chatHistory");
const { splitIntoChunks, selectChunksForCoverage } = await load("textChunks");
const { shuffled } = await load("shuffle");
const { isAppFeedback } = await load("chatFeedback");

// ── timer page numbers ──
const today = "2026-12-28";
const m = studyMetrics({
  byDay: { "2026-12-28": 3600, "2026-12-27": 1800, "2026-12-20": 600, "2026-11-01": 9999 },
  today, currentStreak: 2, avgQuizPct: null,
});
check("days active counts the last 30 days only", m.daysActive === 3);
check("average is over 30 days, idle days included", m.avgDailyMinutes === Math.round(100 / 30));
check("more study than last week = improving", m.trend === "improving");
const none = studyMetrics({ byDay: {}, today, currentStreak: 0, avgQuizPct: null });
check("a new student gets zeros, not NaN", none.productivity === 0 && none.avgDailyMinutes === 0 && none.trend === "stable");
const full = studyMetrics({
  byDay: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`2026-12-${28 - i}`, 3600])),
  today, currentStreak: 30, avgQuizPct: 100,
});
check("productivity tops out at 100", full.productivity === 100);

// ── course completion ──
const topics = [{ id: "a", lesson_count: 4 }, { id: "b", lesson_count: 6 }, { id: "c", lesson_count: null }];
const c = lessonCompletion(topics, [{ topic_id: "a", completed_lessons: ["1", "2"] }, { topic_id: "gone", completed_lessons: ["9"] }]);
check("completion = finished lessons / all lessons", c.completed === 2 && c.total === 10 && c.pct === 20);
check("a course never counts more lessons than it has", lessonCompletion(topics, [{ topic_id: "a", completed_lessons: Array(9).fill("x") }]).completed === 4);
check("no courses = 0%", lessonCompletion([], []).pct === 0);

// ── quiz questions from the AI ──
const q = { question: "2+2?", options: ["1", "2", "3", "4"], correct: 3 };
check("a good question is kept", validQuizQuestions([q]).length === 1);
check('correct sent as "3" becomes 3', validQuizQuestions([{ ...q, correct: "3" }])[0]?.correct === 3);
check("an answer no option has is dropped", validQuizQuestions([{ ...q, correct: 4 }, { ...q, correct: -1 }, { ...q, correct: 1.5 }, { ...q, correct: "D" }]).length === 0);
check("junk is dropped without throwing", validQuizQuestions([null, 5, {}, { ...q, options: ["a"] }]).length === 0 && validQuizQuestions({}).length === 0);

// ── chat history ──
const turns = Array.from({ length: 30 }, (_, i) => ({ content: `m${i}` }));
check("only the last 10 turns are sent, in order", recentTurns(turns).map((t) => t.content).join() === turns.slice(-10).map((t) => t.content).join());
check("long answers are dropped oldest first", recentTurns([{ content: "a".repeat(20000) }, { content: "b".repeat(20000) }, { content: "c" }]).length === 2);
check("the newest message always goes", recentTurns([{ content: "x".repeat(50000) }]).length === 1);

// ── long transcripts ──
const text = Array.from({ length: 4000 }, (_, i) => `Sentence number ${i}.`).join(" ");
const chunks = splitIntoChunks(text, 9000, 450);
check("splitting ends and covers the whole text", chunks[0].startsWith("Sentence number 0.") && chunks.at(-1).endsWith("Sentence number 3999."));
check("no chunk is over the limit", chunks.every((x) => x.length <= 9000));
const picked = selectChunksForCoverage(chunks, 6);
check("six chunks, first and last included", picked.length === 6 && picked[0] === chunks[0] && picked[5] === chunks.at(-1));

// ── shuffle ──
const ids = Array.from({ length: 280 }, (_, i) => i);
const mixed = shuffled(ids);
check("shuffle keeps every item once and leaves the input alone", new Set(mixed).size === 280 && ids[0] === 0 && ids[279] === 279);
const seen = new Set();
for (let i = 0; i < 200; i++) shuffled(ids).slice(0, 15).forEach((x) => seen.add(x));
check("every question in the bank can come up", seen.size > 270);

// ── app feedback in chat ──
check("a study question is not app feedback", !["Solve this problem: 2x+3=7", "How can I improve my maths?", "Explain negative feedback in hormones"].some(isAppFeedback));
check("a complaint about the app is", ["I want to give feedback about the platform", "The app has a bug", "login button not working"].every(isAppFeedback));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
