/**
 * Unit tests for the tutor prompts (src/lib/prompts.ts): every answering
 * prompt asks for checked facts and only the answer.
 *   node tests/unit/prompts.test.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { pathToFileURL, fileURLToPath } from "url";
import { dirname, resolve } from "path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { transformSync } = await import(pathToFileURL(`${ROOT}/node_modules/esbuild/lib/main.js`).href);
const OUT = `${ROOT}/node_modules/.cache/promptstest`;
mkdirSync(OUT, { recursive: true });
const js = transformSync(readFileSync(`${ROOT}/src/lib/prompts.ts`, "utf8"), { loader: "ts", format: "esm" }).code;
writeFileSync(`${OUT}/prompts.mjs`, js);
const P = await import(pathToFileURL(`${OUT}/prompts.mjs`).href);

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}`); }
}

const exam = P.getExamTutorPrompt({ examName: "GATE CS", examContext: "SYLLABUS ENTRIES:\n  - OS", daysRemaining: 10 });
const prompts = {
  tutor: P.TUTOR_SYSTEM_PROMPT,
  photo: P.PHOTO_TUTOR_PROMPT,
  exam,
  doubt: P.getDoubtSystemPrompt(null),
  "exam doubt": P.getDoubtSystemPrompt({ examName: "NEET" }),
  document: P.getDocSystemPrompt("bio.pdf", "Photosynthesis happens in chloroplasts."),
};
for (const [name, text] of Object.entries(prompts)) {
  check(`${name}: has the accuracy rules`, text.includes(P.ACCURACY_RULES));
  check(`${name}: has the answer-only rules`, text.includes(P.ANSWER_ONLY_RULES));
  check(`${name}: does not ask for extra sections`,
    !/highlight common mistakes|end with (a brief summary|key takeaways)|always append|use analogies/i.test(text));
}
check("exam: no out-of-syllabus note", /do not comment on the syllabus/.test(exam) && !/flag it explicitly/.test(exam));
check("exam: retrieved context and pacing kept", exam.includes("- OS") && exam.includes("10 day(s) away"));
check("accuracy: asks to balance half-reactions, with a balanced example", /half-reactions/.test(P.ACCURACY_RULES) && P.ACCURACY_RULES.includes("2 H₂O → O₂ + 4 H⁺ + 4 e⁻"));
check("accuracy: asks for current behaviour and complete lists", /not an old one/.test(P.ACCURACY_RULES) && /no standard item is missing/.test(P.ACCURACY_RULES));
check("answer only: bans a closing recap by name", /never close with a recap[^\n]*Key points/.test(P.ANSWER_ONLY_RULES));
check("answer only: still allows a summary the student asks for", /Unless the student asks for a summary, never close with a recap/.test(P.ANSWER_ONLY_RULES));
check("final check: amounts and a repeated last line", /atoms and charge/.test(P.FINAL_CHECK) && /last line/.test(P.FINAL_CHECK));
check("final check closes the tutor's system message", /\$\{FINAL_CHECK\}`;/.test(readFileSync(`${ROOT}/src/lib/appSettings.ts`, "utf8")));
// Every screen that sends a tutor prompt must end its system message with the
// final check, either through getTutorStyleInstruction() or directly.
const TUTOR_SCREENS = {
  "src/pages/doubts/DoubtInput.tsx": 2,
  "src/pages/doubts/AISolution.tsx": 1,
  "src/pages/doubts/CameraQnA.tsx": 1,
  "src/pages/materials/AITutor.tsx": 1,
  "src/pages/materials/AILearning.tsx": 1,
  "src/components/StudyBuddyAIChat.tsx": 2, // typed message and quick action
};
for (const [file, count] of Object.entries(TUTOR_SCREENS)) {
  const source = readFileSync(`${ROOT}/${file}`, "utf8")
    // `style` counts only where it is the resolved getTutorStyleInstruction().
    .replace(/getTutorStyleInstruction\(\)\.then\(\(style\) =>[\s\S]*?\+ style \}/g,
      (m) => m.replace(/\+ style \}$/, "+ (await getTutorStyleInstruction()) }"));
  const sent = source.match(/role: "system"(?: as const)?, content: .*/g) ?? [];
  const closed = sent.filter((l) => /\+ \(await getTutorStyleInstruction\(\)\) \}|\$\{FINAL_CHECK\}` \}/.test(l));
  check(`${file}: final check closes its system messages`, closed.length === count);
}
check("document: keeps the document text", prompts.document.includes("happens in chloroplasts"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
