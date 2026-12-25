/**
 * Unit tests for question import checks (src/lib/questionImport.ts) and answer
 * matching (api/_answerMatch.js).
 *   node tests/unit/questionImport.test.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { pathToFileURL, fileURLToPath } from "url";
import { dirname, resolve } from "path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { transformSync } = await import(pathToFileURL(`${ROOT}/node_modules/esbuild/lib/main.js`).href);
const OUT = `${ROOT}/node_modules/.cache/questionimporttest`;
mkdirSync(OUT, { recursive: true });
for (const name of ["pyq", "questionImport"]) {
  const js = transformSync(readFileSync(`${ROOT}/src/lib/${name}.ts`, "utf8"), { loader: "ts", format: "esm" }).code
    .replace("@/lib/pyq", "./pyq.mjs");
  writeFileSync(`${OUT}/${name}.mjs`, js);
}
const { validateImport } = await import(pathToFileURL(`${OUT}/questionImport.mjs`).href);
const { isOfficialSource, isPaperPointer } = await import(pathToFileURL(`${OUT}/pyq.mjs`).href);
const { isAnswerCorrect } = await import(pathToFileURL(`${ROOT}/api/_answerMatch.js`).href);

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}`); }
}

const codes = new Set(["gcs-math-discrete"]);
const options = ["a", "b", "c", "d"].map((id) => ({ id, text: `Option ${id}` }));
const base = { question_text: "Q", syllabus_code: "gcs-math-discrete", options, correct_answer: "a" };
const pyq = { ...base, is_pyq: true, pyq_year: 2026, source: "https://gate2026.iitg.ac.in/doc/download/2026/QPs/CS1.pdf" };
const run = (row) => validateImport(JSON.stringify([row]), codes);
const ok = (row) => run(row).errors.length === 0;
const answer = (row) => run(row).valid[0]?.correct_answer;

// Import checks
check("plain practice question accepted", ok(base));
check("sourced PYQ accepted", ok(pyq));
check("PYQ without year rejected", !ok({ ...pyq, pyq_year: undefined }));
check("PYQ without source rejected", !ok({ ...pyq, source: undefined }));
check("PYQ from a coaching site rejected", !ok({ ...pyq, source: "https://www.pw.live/gate/x.pdf" }));
check("year on a non-PYQ rejected", !ok({ ...base, pyq_year: 2026 }));
check("unknown chapter rejected", !ok({ ...base, syllabus_code: "nope" }));
check("answer outside the options rejected", !ok({ ...base, correct_answer: "e" }));
check("answer id matched to option case", answer({ ...base, correct_answer: "B" }) === "b");
check("GATE multi key normalised", answer({ ...pyq, question_type: "multi_correct", correct_answer: "D;A;C" }) === "a,c,d");
check("PYQ number made exact", answer({ ...pyq, question_type: "numerical", options: [], correct_answer: "100" }) === "100 to 100");
check("numerical range kept", answer({ ...pyq, question_type: "numerical", options: [], correct_answer: "4.24 to 4.26" }) === "4.24 to 4.26");
check("reversed range rejected", !ok({ ...pyq, question_type: "numerical", options: [], correct_answer: "5 to 4" }));
check("non-numeric numerical rejected", !ok({ ...pyq, question_type: "numerical", options: [], correct_answer: "abc" }));
check("lookalike host is not official", !isOfficialSource("https://iitg.ac.in.example.com/a.pdf"));
check("NTA is official", isOfficialSource("https://neet.nta.nic.in/a.pdf"));

// Pointers to an official paper
check("pointer recognised", isPaperPointer("Solve this from the official paper: GATE 2026, CS Paper 1, Question 1"));
check("ordinary question is not a pointer", !isPaperPointer("Two dice are rolled."));

// Grading
check("mcq match", isAnswerCorrect("A", "a", "mcq") && !isAnswerCorrect("b", "a", "mcq"));
check("multi any order", isAnswerCorrect("c,a", "a,c", "multi_correct"));
check("multi partial is wrong", !isAnswerCorrect("a", "a,c", "multi_correct"));
check("multi extra is wrong", !isAnswerCorrect("a,b,c", "a,c", "multi_correct"));
check("range includes its ends", isAnswerCorrect("4.24", "4.24 to 4.26", "numerical") && isAnswerCorrect("4.26", "4.24 to 4.26", "numerical"));
check("outside range is wrong", !isAnswerCorrect("4.27", "4.24 to 4.26", "numerical"));
check("negative range", isAnswerCorrect("-2", "-3 to -1", "numerical"));
check("exact key refuses a near miss", !isAnswerCorrect("99", "100 to 100", "numerical"));
check("plain number keeps 1% allowance", isAnswerCorrect("9.80", "9.8", "numerical"));
check("blank and null are wrong", !isAnswerCorrect(" ", "a", "mcq") && !isAnswerCorrect(null, "a", "mcq"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
