/** node tests/unit/aiStream.test.mjs: a broken-off AI answer is an error, not an answer. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

const src = new URL("../../src/lib/aiStreamReader.ts", import.meta.url);
const { code } = esbuild.transformSync(readFileSync(src, "utf8"), { loader: "ts", format: "esm" });
const { readAIStream, INCOMPLETE_ANSWER } = await import(`data:text/javascript,${encodeURIComponent(code)}`);

const text = (content, finish_reason = null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }] })}\n\n`;
const read = async (...chunks) => {
  const seen = [];
  const body = new ReadableStream({
    start(c) { chunks.forEach((x) => c.enqueue(new TextEncoder().encode(x))); c.close(); },
  });
  return { full: await readAIStream(body, (t) => seen.push(t)), seen };
};

assert.deepEqual(await read(text("Hel"), text("lo"), "data: [DONE]\n\n"), { full: "Hello", seen: ["Hel", "lo"] });
const whole = text("Hello");
assert.equal((await read(whole.slice(0, 20), whole.slice(20), "data: [DONE]")).full, "Hello", "split chunks, no last newline");
assert.equal((await read(text("Hello", "length"))).full, "Hello", "finish_reason is enough");
const broken = { message: INCOMPLETE_ANSWER };
await assert.rejects(read(text("Hel")), broken, "ended early");
await assert.rejects(read(text("Hel"), '\n\ndata: {"error":{"message":"x"}}\n\n'), broken, "error event");
// What api/groq.ts sends when the break falls in the middle of a line.
await assert.rejects(read(text("Hel"), 'data: {"choi', '\n\ndata: {"error":{"message":"x"}}\n\n'), broken);

console.log("AI stream: all checks passed");
