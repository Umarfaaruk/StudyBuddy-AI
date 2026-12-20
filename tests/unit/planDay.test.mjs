/**
 * Unit tests for study plan day normalisation (src/lib/planDay.ts).
 *   node tests/unit/planDay.test.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { pathToFileURL, fileURLToPath } from "url";
import { dirname, resolve } from "path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { transformSync } = await import(pathToFileURL(`${ROOT}/node_modules/esbuild/lib/main.js`).href);
const OUT = `${ROOT}/node_modules/.cache/plandaytest`;
mkdirSync(OUT, { recursive: true });
const js = transformSync(readFileSync(`${ROOT}/src/lib/planDay.ts`, "utf8"), { loader: "ts", format: "esm" }).code;
writeFileSync(`${OUT}/planDay.mjs`, js);
const { normalizePlanDay, officialPapersLink } = await import(pathToFileURL(`${OUT}/planDay.mjs`).href);

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}`); }
}
const toText = (t) => (typeof t === "string" ? t : "");

// Diagnostic plan row (src/lib/studyPlan.ts) — used to render as an empty card.
const diag = normalizePlanDay({
  date: "2026-12-21", syllabusNodeId: "node-1", topic: "Thermodynamics", subject: "Physics",
  minutes: 90, reason: "Scored 20% in the diagnostic — start from fundamentals.", priority: "critical",
}, 0, toText);
check("diagnostic: title from topic", diag.title === "Thermodynamics");
check("diagnostic: minutes from minutes", diag.minutes === 90);
check("diagnostic: tasks generated", diag.tasks.length === 3 && diag.tasks.some((t) => t.includes("previous year")));
check("diagnostic: keeps node, date, priority, reason", diag.syllabusNodeId === "node-1" && diag.date === "2026-12-21" && diag.priority === "critical" && !!diag.reason);
check("diagnostic: day number from index", diag.dayNumber === 1);

// AI plan row — unchanged behaviour.
const ai = normalizePlanDay({ day: 3, title: "Kinematics", tasks: ["Read ch 2", "Solve 10 problems"], estimated_minutes: 45, completed: true }, 2, toText);
check("ai: title kept", ai.title === "Kinematics");
check("ai: tasks kept", ai.tasks.length === 2);
check("ai: minutes kept", ai.minutes === 45);
check("ai: completed kept", ai.completed === true);
check("ai: no node", ai.syllabusNodeId === null);

// Junk row never crashes.
const junk = normalizePlanDay(null, 4, toText);
check("junk: falls back", junk.title === "Day 5" && junk.minutes === 60 && junk.tasks.length === 0);

check("links: gate", officialPapersLink("gate-cs")?.url.includes("iitkgp"));
check("links: neet", officialPapersLink("neet")?.url.includes("nta"));
check("links: unknown", officialPapersLink("x") === null && officialPapersLink(null) === null);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
