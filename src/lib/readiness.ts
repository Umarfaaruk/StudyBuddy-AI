/** Pure, so it is unit-tested in tests/unit/readiness.test.mjs. */

/**
 * Readiness blends what we know, weighted by how much it predicts exam marks:
 * mock performance (if any) counts most, then mastery on practised chapters,
 * then how much of the syllabus has been touched at all. A student who has
 * mastered three chapters out of fifty is not 90% ready, so coverage caps the
 * mastery signal.
 */
export function computeReadiness(input: {
  meanMastery: number | null;
  coverage: number; // 0-1
  latestMockScore: number | null;
  diagnosticPct: number | null;
}): number | null {
  const { meanMastery, coverage, latestMockScore, diagnosticPct } = input;
  const parts: Array<[number, number]> = [];
  if (latestMockScore !== null) parts.push([latestMockScore, 0.45]);
  if (meanMastery !== null) parts.push([meanMastery * Math.min(1, 0.3 + coverage), 0.4]);
  else if (diagnosticPct !== null) parts.push([diagnosticPct, 0.4]);
  parts.push([coverage * 100, 0.15]);

  if (latestMockScore === null && meanMastery === null && diagnosticPct === null) return null;

  const weight = parts.reduce((s, [, w]) => s + w, 0);
  const score = parts.reduce((s, [v, w]) => s + v * w, 0) / weight;
  return Math.max(0, Math.min(100, Math.round(score)));
}
