/**
 * Unit tests for the bad-word filter (src/lib/profanity.ts).
 *   node tests/unit/profanity.test.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { pathToFileURL, fileURLToPath } from "url";
import { dirname, resolve } from "path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { transformSync } = await import(pathToFileURL(`${ROOT}/node_modules/esbuild/lib/main.js`).href);
const OUT = `${ROOT}/node_modules/.cache/profanitytest`;
mkdirSync(OUT, { recursive: true });
const js = transformSync(readFileSync(`${ROOT}/src/lib/profanity.ts`, "utf8"), { loader: "ts", format: "esm" }).code;
writeFileSync(`${OUT}/profanity.mjs`, js);
const { containsProfanity, findProfaneField } = await import(pathToFileURL(`${OUT}/profanity.mjs`).href);

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}`); }
}

const blocked = [
  "fuck you", "FUUUCK", "f*ck this", "sh*t app", "f u c k", "f.u.c.k", "a$$hole", "motherfucker",
  "b1tch", "you ass", "nee amma ni dengu", "lanja kodaka", "sulliga", "chutiya", "bhenchodd",
  "madarchod", "thevidiya", "bokachoda",
  "लंड", "चूतिया", "లంజ", "దెంగు", "புண்டை", "ಸೂಳೆ", "മൈര്", "খানকি", "حرامی",
];
const allowed = [
  "class 10 physics", "assess the assignment", "dengue fever symptoms", "sex chromosomes in humans",
  "as soon as possible", "Scunthorpe", "the cocktail of acids", "chod do yaar", "please fix login",
  "grass and glass", "pus cells in infection", "analysis of hits", "munda", "Niger river",
  "Sunni and Shia", "tune the radio", "sole proprietor", "login fix chei ra", "Moda",
  "", null, undefined,
];
for (const t of blocked) check(`blocks ${JSON.stringify(t)}`, containsProfanity(t));
for (const t of allowed) check(`allows ${JSON.stringify(t)}`, !containsProfanity(t));
check("findProfaneField names the bad field", findProfaneField({ title: "ok", description: "shit" }) === "description");
check("findProfaneField returns null when clean", findProfaneField({ title: "ok", description: "fine" }) === null);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
