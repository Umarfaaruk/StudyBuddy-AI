/**
 * Unit tests for the Exam Prep readiness score (src/lib/readiness.ts).
 *   node tests/unit/readiness.test.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { pathToFileURL, fileURLToPath } from "url";
import { dirname, resolve } from "path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { transformSync } = await import(pathToFileURL(`${ROOT}/node_modules/esbuild/lib/main.js`).href);
const OUT = `${ROOT}/node_modules/.cache/readinesstest`;
mkdirSync(OUT, { recursive: true });
const js = transformSync(readFileSync(`${ROOT}/src/lib/readiness.ts`, "utf8"), { loader: "ts", format: "esm" }).code;
writeFileSync(`${OUT}/readiness.mjs`, js);
const { computeReadiness } = await import(pathToFileURL(`${OUT}/readiness.mjs`).href);

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}`); }
}

const none = { meanMastery: null, coverage: 0, latestMockScore: null, diagnosticPct: null };
check("no signal at all gives null", computeReadiness(none) === null);

const diagOnly = computeReadiness({ ...none, diagnosticPct: 60 });
check("diagnostic alone gives a score", typeof diagOnly === "number" && diagOnly > 0 && diagOnly < 60);

const narrow = computeReadiness({ ...none, meanMastery: 95, coverage: 0.05 });
const broad = computeReadiness({ ...none, meanMastery: 95, coverage: 0.9 });
check("high mastery on few chapters is not high readiness", narrow < 50);
check("coverage raises readiness at equal mastery", broad > narrow);

const withMock = computeReadiness({ meanMastery: 50, coverage: 0.5, latestMockScore: 90, diagnosticPct: 40 });
const lowMock = computeReadiness({ meanMastery: 50, coverage: 0.5, latestMockScore: 20, diagnosticPct: 40 });
check("mock score moves readiness", withMock > lowMock);

const maxed = computeReadiness({ meanMastery: 100, coverage: 1, latestMockScore: 100, diagnosticPct: 100 });
check("perfect inputs give 100", maxed === 100);
check("result stays within 0-100", [diagOnly, narrow, broad, withMock, lowMock, maxed].every((v) => v >= 0 && v <= 100));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
