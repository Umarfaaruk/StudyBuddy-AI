/**
 * Unit tests for startup recovery from stale files (src/lib/staleChunk.ts).
 *   node tests/unit/staleChunk.test.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { pathToFileURL, fileURLToPath } from "url";
import { dirname, resolve } from "path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { transformSync } = await import(pathToFileURL(`${ROOT}/node_modules/esbuild/lib/main.js`).href);
const OUT = `${ROOT}/node_modules/.cache/stalechunktest`;
mkdirSync(OUT, { recursive: true });
const js = transformSync(readFileSync(`${ROOT}/src/lib/staleChunk.ts`, "utf8"), { loader: "ts", format: "esm" }).code;
writeFileSync(`${OUT}/staleChunk.mjs`, js);

let reloads = 0;
const store = new Map();
const working = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, v),
  removeItem: (k) => store.delete(k),
};
globalThis.window = { location: { reload: () => { reloads++; } } };
globalThis.sessionStorage = working;
const { isChunkLoadError, reloadOnceForStaleChunk, clearBootReload } =
  await import(pathToFileURL(`${OUT}/staleChunk.mjs`).href);

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}`); }
}

// The first two are the messages seen in production logs.
const css = new Error("Unable to preload CSS for /assets/App-Bf9D0KMf.css");
const js1 = new TypeError("Failed to fetch dynamically imported module: https://x/assets/ErrorBoundary-DDyHEFOk.js");
check("css preload error is a load error", isChunkLoadError(css));
check("chrome/safari import error is a load error", isChunkLoadError(js1));
check("older safari import error is a load error", isChunkLoadError(new TypeError("Importing a module script failed.")));
check("firefox import error is a load error", isChunkLoadError(new TypeError("error loading dynamically imported module: https://x/a.js")));
check("code error is not a load error", !isChunkLoadError(new TypeError("x is not a function")));

check("code error does not reload", !reloadOnceForStaleChunk(new Error("boom")) && reloads === 0);
check("first load error reloads", reloadOnceForStaleChunk(css) && reloads === 1);
check("second load error does not loop", !reloadOnceForStaleChunk(css) && reloads === 1);
clearBootReload();
check("a successful start allows recovery again", reloadOnceForStaleChunk(js1) && reloads === 2);

globalThis.sessionStorage = { getItem() { throw new Error("blocked"); }, setItem() {}, removeItem() { throw new Error("blocked"); } };
check("blocked storage never reloads", !reloadOnceForStaleChunk(css) && reloads === 2);
clearBootReload();
check("blocked storage does not throw on clear", true);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
