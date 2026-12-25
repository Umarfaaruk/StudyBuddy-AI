/** Rule for new passwords (src/lib/passwordRules.ts). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

const ts = readFileSync(new URL("../../src/lib/passwordRules.ts", import.meta.url), "utf8");
const { code } = await esbuild.transform(ts, { loader: "ts", format: "esm" });
const { passwordIssue } = await import("data:text/javascript," + encodeURIComponent(code));

const cases = [
  ["Mango7River", "", true],
  ["Mango7Rive", "", true],
  ["Mango7Riv", "", false],        // 9 characters
  ["mango7river", "", false],      // no capital
  ["MANGO7RIVER", "", false],      // no small letter
  ["MangoRiver", "", false],       // no number
  ["Password12345", "", false],    // common
  ["Umarfaruk2026", "umarfaruk@example.com", false],
  ["Mango7River", "man@example.com", true], // short email names are not matched
  ["", "", false],
];
for (const [password, email, ok] of cases) {
  assert.equal(passwordIssue(password, email) === null, ok, `${password} / ${email}`);
}
console.log(`password rules: ${cases.length} checks passed`);
