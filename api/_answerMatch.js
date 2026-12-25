/**
 * Answer comparison, shared by the signed-in grader (grade.ts) and the public
 * free-test grader (public-grade.ts) so the two can never disagree.
 */

// "4.24 to 4.26", the form official GATE keys use for numerical answers.
const RANGE = /^(-?\d+(?:\.\d+)?)\s*to\s*(-?\d+(?:\.\d+)?)$/;

/** Option ids in a multiple-select answer, sorted: "C;a" and "a,c" are equal. */
const optionSet = (s) => [...new Set(s.split(/[,;\s]+/).filter(Boolean))].sort().join(",");

/**
 * Case- and whitespace-insensitive.
 *   numerical      a range key accepts anything inside it, ends included; a
 *                  plain number allows 1% so "9.8" and "9.80" both pass.
 *   multi_correct  every correct option and no wrong one, in any order.
 *
 * @param {string | null | undefined} submitted
 * @param {string | null | undefined} correct
 * @param {string} questionType
 * @returns {boolean}
 */
export function isAnswerCorrect(submitted, correct, questionType) {
  if (submitted == null || correct == null) return false;
  const a = submitted.trim().toLowerCase();
  const b = correct.trim().toLowerCase();
  if (!a) return false;

  if (questionType === "numerical") {
    const given = Number(a);
    const range = RANGE.exec(b);
    if (range) {
      return Number.isFinite(given)
        && given >= Number(range[1]) - 1e-9
        && given <= Number(range[2]) + 1e-9;
    }
    const key = Number(b);
    if (Number.isFinite(given) && Number.isFinite(key)) {
      return Math.abs(given - key) <= Math.max(Math.abs(key) * 0.01, 1e-6);
    }
    return a === b;
  }

  if (questionType === "multi_correct") return optionSet(a) === optionSet(b);
  return a === b;
}
