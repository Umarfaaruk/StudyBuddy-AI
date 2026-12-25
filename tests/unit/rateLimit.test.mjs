/** Per-IP limiter for the public endpoints. */
import assert from "node:assert/strict";
import { allowForIp } from "../../api/_rateLimit.js";

const from = (ip) => ({ headers: { "x-real-ip": ip } });
const t0 = 1_000_000;

for (let i = 0; i < 3; i++) assert.equal(allowForIp(from("1.1.1.1"), "a", 3, t0), true);
assert.equal(allowForIp(from("1.1.1.1"), "a", 3, t0), false);
assert.equal(allowForIp(from("2.2.2.2"), "a", 3, t0), true);
assert.equal(allowForIp(from("1.1.1.1"), "b", 3, t0), true);
assert.equal(allowForIp(from("1.1.1.1"), "a", 3, t0 + 60_000), true);
assert.equal(allowForIp({ headers: {} }, "a", 0, t0), true);

console.log("rate limit: 6 checks passed");
