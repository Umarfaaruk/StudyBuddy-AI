/**
 * Unit tests for the XP rules (src/lib/xpRules.ts) and the idle check
 * thresholds (src/lib/idleCheck.ts).
 *   node tests/unit/xpRules.test.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { pathToFileURL, fileURLToPath } from "url";
import { dirname, resolve } from "path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { transformSync } = await import(pathToFileURL(`${ROOT}/node_modules/esbuild/lib/main.js`).href);
const OUT = `${ROOT}/node_modules/.cache/xprulestest`;
mkdirSync(OUT, { recursive: true });
async function load(name) {
  const js = transformSync(readFileSync(`${ROOT}/src/lib/${name}.ts`, "utf8"), { loader: "ts", format: "esm" }).code;
  writeFileSync(`${OUT}/${name}.mjs`, js);
  return import(pathToFileURL(`${OUT}/${name}.mjs`).href);
}
const X = await load("xpRules");
const I = await load("idleCheck");

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}`); }
}

// ── study time ──
check("30 min of study = 30 XP", X.studySessionXp(30 * 60) === 30);
check("study XP capped at 60 a day", X.studySessionXp(5 * 3600) === 60);
check("cap counts what was earned earlier today", X.studySessionXp(30 * 60, 45) === 15);
check("nothing left once the cap is hit", X.studySessionXp(30 * 60, 60) === 0);
check("partial minutes don't count", X.studySessionXp(59) === 0);

// ── quiz ──
const first = X.quizXp({ correct: 4, total: 5, prevBestCorrect: null, prevBestPct: null, prevTopicAvgPct: null });
check("first attempt: 10 per correct + 80% bonus", first.total === 60);
const retakeSame = X.quizXp({ correct: 4, total: 5, prevBestCorrect: 4, prevBestPct: 80, prevTopicAvgPct: 80 });
check("retaking the same quiz with the same score earns nothing", retakeSame.total === 0);
const retakeBetter = X.quizXp({ correct: 5, total: 5, prevBestCorrect: 3, prevBestPct: 60, prevTopicAvgPct: 60 });
check("retake pays only for new correct answers (+20 first time at 80%)", retakeBetter.total === 2 * 10 + 20);
const weak = X.quizXp({ correct: 3, total: 5, prevBestCorrect: null, prevBestPct: null, prevTopicAvgPct: 40 });
check("weak chapter (40%) jumping to 60% earns the improvement bonus", weak.total === 30 + 30 && weak.lines.some((l) => /Weak chapter/.test(l.label)));
const notWeak = X.quizXp({ correct: 3, total: 5, prevBestCorrect: null, prevBestPct: null, prevTopicAvgPct: 55 });
check("a 5-point gain is not enough for the bonus", notWeak.total === 30);
check("zero-question quiz earns nothing", X.quizXp({ correct: 0, total: 0, prevBestCorrect: null, prevBestPct: null, prevTopicAvgPct: null }).total === 0);

// ── mock ──
const m1 = X.mockXp({ correct: 40, scorePct: 44.4, prevBestPct: null });
check("first mock: 2 per correct + 50", m1.total === 80 + 50);
const m2 = X.mockXp({ correct: 50, scorePct: 55.5, prevBestPct: 44.4 });
check("beating the best mock by 11.1 points adds ~56", m2.total === 100 + 56);
const m3 = X.mockXp({ correct: 30, scorePct: 33, prevBestPct: 44.4 });
check("a lower mock earns only correct-answer XP", m3.total === 60);
check("correct-answer XP capped at 150", X.mockXp({ correct: 180, scorePct: 99, prevBestPct: 99 }).total === 150);
check("never above the add_xp limit", X.mockXp({ correct: 100000, scorePct: 100, prevBestPct: 0 }).total <= X.XP_LIMITS.mock.perAward);

// ── limits shared with the database ──
const bestQuiz = X.quizXp({ correct: 5, total: 5, prevBestCorrect: null, prevBestPct: null, prevTopicAvgPct: 40 });
check("a perfect 5-question quiz with every bonus fits the quiz limit", bestQuiz.total === 100 && bestQuiz.total <= X.XP_LIMITS.quiz.perAward);
const sql = readFileSync(`${ROOT}/supabase/migrations/0025_lock_xp_and_leaderboard.sql`, "utf8");
for (const [source, l] of Object.entries(X.XP_LIMITS)) {
  const m = sql.match(new RegExp(`when '${source}'\\s+then v_per_award := (\\d+);\\s+v_per_day := (\\d+);`));
  check(`${source} limits match migration 0025`, !!m && Number(m[1]) === l.perAward && Number(m[2]) === l.perDay);
}
check("a full grant is shown as asked", X.grantedAward(bestQuiz, 100) === bestQuiz);
const trimmed = X.grantedAward(bestQuiz, 40);
check("a trimmed grant shows the real number and says why", trimmed.total === 40 && /limit/.test(trimmed.lines[0].label));

// ── streak + freeze ──
const base = { current: 5, longest: 5, lastFreezeDate: null, freezeSupported: true };
check("studied yesterday: streak +1", X.nextStreak({ ...base, lastStudyDate: "2026-12-18" }, "2026-12-19").current === 6);
check("already studied today: unchanged", X.nextStreak({ ...base, lastStudyDate: "2026-12-19" }, "2026-12-19").current === 5);
const frozen = X.nextStreak({ ...base, lastStudyDate: "2026-12-17" }, "2026-12-19");
check("one missed day uses the freeze and keeps the streak", frozen.current === 6 && frozen.freezeUsedOn === "2026-12-18");
const used = X.nextStreak({ ...base, lastStudyDate: "2026-12-17", lastFreezeDate: "2026-12-15" }, "2026-12-19");
check("freeze used 4 days ago: streak resets", used.current === 1 && used.freezeUsedOn === null);
check("freeze refills after 7 days", X.nextStreak({ ...base, lastStudyDate: "2026-12-17", lastFreezeDate: "2026-12-10" }, "2026-12-19").current === 6);
check("two missed days: streak resets", X.nextStreak({ ...base, lastStudyDate: "2026-12-16" }, "2026-12-19").current === 1);
check("no freeze before the migration", X.nextStreak({ ...base, freezeSupported: false, lastStudyDate: "2026-12-17" }, "2026-12-19").current === 1);
check("longest streak kept", X.nextStreak({ current: 2, longest: 9, lastStudyDate: "2026-12-18", lastFreezeDate: null, freezeSupported: true }, "2026-12-19").longest === 9);

// ── streak on screen ──
const lit = { current_streak: 5, last_study_date: "2026-12-18", last_freeze_date: null };
check("studied yesterday: streak still shown", X.activeStreak(lit, "2026-12-19") === 5);
check("one missed day with a ready freeze: still shown", X.activeStreak(lit, "2026-12-20") === 5);
check("one missed day, freeze spent: shows 0", X.activeStreak({ ...lit, last_freeze_date: "2026-12-16" }, "2026-12-20") === 0);
check("two missed days: shows 0", X.activeStreak(lit, "2026-12-21") === 0);
check("no streak row: shows 0", X.activeStreak(null, "2026-12-19") === 0);
check("what is shown agrees with the next save", (() => {
  for (let gap = 0; gap < 5; gap++) for (const freeze of [null, "2026-12-01", "2026-12-17"]) {
    const today = `2026-12-${18 + gap}`;
    const shown = X.activeStreak({ ...lit, last_freeze_date: freeze }, today);
    const next = X.nextStreak({ ...base, lastStudyDate: "2026-12-18", lastFreezeDate: freeze }, today).current;
    if ((shown > 0) !== (next > 1)) return false;
  }
  return true;
})());

// ── milestone ──
check("milestone is always ahead", X.nextXpMilestone(0) === 500 && X.nextXpMilestone(499) === 500 && X.nextXpMilestone(500) === 1000);

// ── weekly board ──
const wed = new Date(2026, 11, 16, 15, 0); // Wed 16 Dec 2026
const ws = X.weekStart(wed);
check("week starts Monday", ws.getDay() === 1 && ws.getDate() === 14 && ws.getHours() === 0);
check("Sunday belongs to the week that started Monday", X.weekStart(new Date(2026, 11, 20, 12)).getDate() === 14);
check("Wednesday afternoon: 5 days to reset", X.daysUntilWeeklyReset(wed) === 5);

// ── idle check ──
const ctx = { pathname: "/lessons/abc", passive: false, confirmations: 0 };
check("19 min idle: no popup", !I.shouldAskIfIdle(19 * 60e3, ctx));
check("20 min idle: popup", I.shouldAskIfIdle(20 * 60e3, ctx));
check("watching a video: waits 90 min", !I.shouldAskIfIdle(60 * 60e3, { ...ctx, passive: true }) && I.shouldAskIfIdle(90 * 60e3, { ...ctx, passive: true }));
check("focus timer page: waits 50 min", !I.shouldAskIfIdle(40 * 60e3, { ...ctx, pathname: "/timer" }));
check("each 'I'm here' doubles the wait", I.idleThresholdMs({ ...ctx, confirmations: 1 }) === 40 * 60e3);
check("wait never above 2 hours", I.idleThresholdMs({ ...ctx, passive: true, confirmations: 3 }) === I.IDLE_MAX_MS);
check("never during a mock test", !I.shouldAskIfIdle(10 * 3600e3, { ...ctx, pathname: "/mock/xyz" }));
check("never during the diagnostic", !I.shouldAskIfIdle(10 * 3600e3, { ...ctx, pathname: "/diagnostic" }));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
