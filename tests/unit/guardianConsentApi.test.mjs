/**
 * The guardian email link end to end, against an in-memory Supabase and Resend.
 *   node tests/unit/guardianConsentApi.test.mjs
 * Covers what must hold on the server: who can approve, what declining does,
 * and how often a student can make us email an address they typed.
 */
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const root = fileURLToPath(new URL("../..", import.meta.url));
const out = `${root}node_modules/.cache/guardian-consent-test-${process.pid}/`;
mkdirSync(out, { recursive: true });
process.on("exit", () => rmSync(out, { recursive: true, force: true }));
await esbuild.build({
  entryPoints: { consent: `${root}api/guardian-consent.ts`, submit: `${root}api/onboarding/submit.ts`,
    admin: `${root}api/admin-delete-user.ts` },
  outdir: out, outExtension: { ".js": ".mjs" },
  bundle: true, packages: "external", format: "esm", platform: "node", logLevel: "error",
});

Object.assign(process.env, {
  SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service", RESEND_API_KEY: "re_test",
  PUBLIC_APP_URL: "https://app.test", RESEND_FROM: "StudyBudieai <support@studybudieai.com>",
});

const UID = "11111111-1111-4111-8111-111111111111";
const ADMIN = "44444444-4444-4444-8444-444444444444";
const tables = {
  guardian_consents: [],
  profiles: [{ id: UID, full_name: 'Ravi <a href="http://evil.test">', role: "student", is_active: true },
    { id: ADMIN, role: "admin", is_active: true }],
  user_preferences: [],
};
const mails = [];
let ban = "none";
let resendFails = false;
let failSave = null; // table whose PATCH fails
let onSave = null; // runs once, just before a PATCH: the other handler getting in between

const reply = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

globalThis.fetch = async (input, init = {}) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const body = request.method === "GET" ? null : await request.json();
  if (url.hostname === "api.resend.com") {
    if (resendFails) return reply({ name: "validation_error", message: "bad", statusCode: 422 }, 422);
    mails.push(body);
    return reply({ id: "mail" });
  }
  if (url.pathname === "/auth/v1/user") {
    if (request.headers.get("authorization") === "Bearer admin") return reply({ id: ADMIN, email: "a@b.c" });
    return request.headers.get("authorization") === "Bearer student"
      ? reply({ id: UID, email: "ravi@gmail.com" })
      : reply({ message: "bad token" }, 401);
  }
  if (url.pathname === `/auth/v1/admin/users/${UID}`) {
    ban = body.ban_duration;
    return reply({ id: UID });
  }
  const table = tables[url.pathname.replace("/rest/v1/", "")];
  assert.ok(table, `unexpected request ${request.method} ${url}`);
  if (request.method === "POST") {
    const key = url.searchParams.get("on_conflict");
    const row = table.find((r) => r[key] === body[key]);
    if (row) Object.assign(row, body);
    else table.push({
      verification_token: "22222222-2222-4222-8222-222222222222", verification_sent_at: null,
      verification_send_count: 0, verified_at: null, withdrawn_at: null, ...body,
    });
    return reply([], 201);
  }
  if (request.method === "PATCH" && onSave) { const run = onSave; onSave = null; run(); }
  if (request.method === "PATCH" && table === tables[failSave]) return reply({ message: "down" }, 500);
  const rows = table.filter((r) => [...url.searchParams].every(([k, v]) => {
    if (v.startsWith("eq.")) return String(r[k]) === v.slice(3);
    if (v === "is.null") return r[k] == null;
    return true;
  }));
  if (request.method === "PATCH") rows.forEach((r) => Object.assign(r, body));
  return reply(rows);
};
console.error = () => {};

const consent = (await import(pathToFileURL(`${out}consent.mjs`).href)).default;
const submit = (await import(pathToFileURL(`${out}submit.mjs`).href)).default;
const admin = (await import(pathToFileURL(`${out}admin.mjs`).href)).default;
async function call(handler, body, student = false) {
  const res = {
    code: 0, json_: null, setHeader() {},
    status(c) { this.code = c; return this; },
    json(b) { this.json_ = b; return this; },
  };
  await handler({ method: "POST", headers: student ? { authorization: "Bearer student" } : {}, body }, res);
  return { code: res.code, ...res.json_ };
}

const onboard = (guardianEmail, dateOfBirth = "2012-05-10") => call(submit, {
  flowType: "GATE", examTrackId: "gate-cs", targetExamDate: null, dateOfBirth,
  answers: {
    candidateStage: "Final year", attemptNumber: "First", targetGoal: "PSU recruitment", targetScore: 750,
    weakSubjects: ["Engineering Mathematics"], preparationMode: "Self-study", studyHoursPerDay: "4-6",
  },
  guardian: {
    guardianName: "Anita", guardianEmail, guardianRelationship: "Mother", guardianConsentConfirmed: true,
  },
}, true);
const record = () => tables.guardian_consents[0];

// Onboarding
assert.equal((await onboard("r.avi+mom@gmail.com")).code, 422, "own inbox is refused");
assert.equal(mails.length, 0);
assert.equal((await onboard("mom@example.com")).code, 200);
assert.equal(mails.length, 1);
assert.deepEqual([mails[0].to].flat(), ["mom@example.com"]);
assert.match(mails[0].from, /support@studybudieai\.com/);
assert.ok(mails[0].html.includes(`https://app.test/parent-consent?token=${record().verification_token}`));
assert.ok(!/evil\.test|<a href="http:/.test(mails[0].html + mails[0].subject), "student cannot inject a link");
assert.equal(record().verified_at, null, "submitting is not verifying");

// The link
const token = record().verification_token;
assert.equal((await call(consent, { action: "lookup", token: "nope" })).code, 404);
assert.equal((await call(consent, { action: "approve", token: "33333333-3333-4333-8333-333333333333" })).code, 404);
const looked = await call(consent, { action: "lookup", token });
assert.equal(looked.status, "pending");
assert.ok(!("guardian_email" in looked) && !("user_id" in looked));
assert.equal(record().verified_at, null, "opening the link does not approve");

// Resending
const resend = (guardianEmail) => call(consent, { action: "resend", guardianEmail }, true);
assert.equal((await call(consent, { action: "resend" })).code, 401);
assert.equal((await resend("mom@example.com")).code, 429, "two minute wait");
assert.equal((await resend("ravi@gmail.com")).code, 422);
const hourAgo = () => new Date(Date.now() - 3_600_000).toISOString();
assert.equal((await resend("mum@example.com")).code, 429);
assert.equal(record().verification_token, token, "too soon to send: the working link is kept");
assert.equal(record().guardian_email, "mom@example.com");
record().verification_sent_at = hourAgo();
assert.equal((await resend("mum@example.com")).code, 200);
assert.notEqual(record().verification_token, token, "a new address gets a new link");
assert.equal((await call(consent, { action: "approve", token })).code, 404, "the old link is dead");
resendFails = true;
record().verification_sent_at = hourAgo();
assert.equal((await resend("mum@example.com")).code, 502);
resendFails = false;
assert.equal((await resend("mum@example.com")).code, 200, "a failed send can be retried at once");
record().verification_send_count = 5;
record().verification_sent_at = hourAgo();
assert.equal((await resend("mum@example.com")).code, 429, "send limit");

const atLimit = record().verification_token;
assert.equal((await resend("dad@example.com")).code, 429);
assert.equal(record().verification_token, atLimit, "at the limit: the working link is kept");

// Expiry, approve, withdraw, change of mind
const live = record().verification_token;
record().verification_sent_at = new Date(Date.now() - 31 * 86_400_000).toISOString();
assert.equal((await call(consent, { action: "approve", token: live })).code, 404, "expired");
record().verification_sent_at = hourAgo();
assert.equal((await call(consent, { action: "approve", token: live })).status, "approved");
assert.ok(record().verified_at);
assert.equal(ban, "none");
assert.equal((await onboard("other@example.com")).code, 200);
assert.equal(record().guardian_email, "mum@example.com", "a confirmed record is not overwritten");
assert.equal((await call(consent, { action: "decline", token: live })).status, "declined");
assert.equal(ban, "876000h", "declining blocks login");
assert.equal((await onboard("mum@example.com")).code, 403);
assert.equal((await onboard("mum@example.com", "1998-01-01")).code, 403, "an adult birthday does not undo a refusal");
assert.equal((await resend("mum@example.com")).code, 403);
assert.equal((await call(consent, { action: "approve", token: live })).status, "approved");
assert.equal(ban, "none", "agreeing lifts the block");
assert.equal(record().withdrawn_at, null);
assert.equal((await onboard("mum@example.com", "1998-01-01")).code, 409, "date of birth cannot be swapped");

// Admin suspension and a guardian's refusal block the same login
const setActive = (action, adminToken = "admin") => call(admin, { uid: UID, adminToken, action });
const profile = tables.profiles[0];
assert.equal((await setActive("suspend", "student")).code, 403, "students cannot suspend");
assert.equal((await setActive("nonsense")).code, 400);
assert.equal(ban, "none");
assert.equal((await setActive("suspend")).code, 200);
assert.equal(ban, "876000h", "suspending blocks login");
assert.equal(profile.is_active, false);
await call(consent, { action: "decline", token: live });
await call(consent, { action: "approve", token: live });
assert.equal(ban, "876000h", "a guardian agreeing does not lift a suspension");
await call(consent, { action: "decline", token: live });
assert.equal((await setActive("activate")).guardianRefused, true);
assert.equal(profile.is_active, true);
assert.equal(ban, "876000h", "activating does not undo a guardian's refusal");
await call(consent, { action: "approve", token: live });
assert.equal(ban, "none");
await setActive("suspend");
assert.equal((await setActive("activate")).code, 200);
assert.equal(ban, "none", "activating restores login");

// A failed save puts the login back to what is stored
failSave = "profiles";
assert.equal((await setActive("suspend")).code, 500);
assert.equal(ban, "none", "a suspension that was not saved does not block login");
failSave = null;
await setActive("suspend");
failSave = "profiles";
assert.equal((await setActive("activate")).code, 500);
assert.equal(ban, "876000h", "still suspended, still blocked");
failSave = null;

// Both answering at once
onSave = () => { record().withdrawn_at = new Date().toISOString(); ban = "876000h"; };
assert.equal((await setActive("activate")).guardianRefused, true);
assert.equal(ban, "876000h", "a refusal during activation still blocks login");
await setActive("suspend");
onSave = () => { profile.is_active = true; };
await call(consent, { action: "approve", token: live });
assert.equal(ban, "none", "activated during an approval: nothing blocks login");

console.log("guardian consent API: all checks passed");
