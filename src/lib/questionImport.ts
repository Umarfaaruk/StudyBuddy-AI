/**
 * QUESTION IMPORT VALIDATION
 * ==========================
 * Pure checks behind Admin -> Question Bank, kept apart from the screen so they
 * can be unit tested.
 *
 * Students trust the PYQ badge, so a row may only claim to be a previous year
 * question when it names its year and links to the official paper.
 */

import type { Difficulty } from "@/lib/examTracks";
import { isOfficialSource } from "@/lib/pyq";

export interface ImportRow {
  question_text: string;
  syllabus_code?: string;
  question_type?: string;
  options?: { id: string; text: string }[];
  correct_answer?: string;
  explanation?: string;
  difficulty?: Difficulty;
  is_pyq?: boolean;
  pyq_year?: number;
  pyq_session?: string;
  source?: string;
  tags?: string[];
}

export interface ValidationResult {
  valid: ImportRow[];
  errors: { row: number; message: string }[];
}

const VALID_TYPES = ["mcq", "multi_correct", "numerical", "assertion_reason"];
const VALID_DIFFICULTY = ["easy", "medium", "hard"];

const NUMBER = String.raw`-?\d+(?:\.\d+)?`;
const NUMERIC_KEY = new RegExp(`^(${NUMBER})(?:\\s*to\\s*(${NUMBER}))?$`, "i");

/** The answer in the form the grader stores, or an error message. */
function normaliseAnswer(row: ImportRow, type: string): { answer: string } | { error: string } {
  const raw = String(row.correct_answer).trim();

  if (type === "numerical") {
    const m = NUMERIC_KEY.exec(raw);
    if (!m) return { error: `numerical answer must be a number or "low to high"` };
    const high = m[2] ?? m[1];
    if (Number(m[1]) > Number(high)) return { error: "numerical range is reversed" };
    // An official key is exact, so it must not get the grader's 1% allowance.
    return { answer: m[2] || row.is_pyq ? `${m[1]} to ${high}` : m[1] };
  }

  const ids = new Map((row.options ?? []).map((o) => [String(o.id).toLowerCase(), String(o.id)]));
  if (ids.size === 0) return { answer: raw };
  const picked = type === "multi_correct" ? raw.split(/[,;\s]+/).filter(Boolean) : [raw];
  const resolved = picked.map((p) => ids.get(p.toLowerCase()));
  if (resolved.some((id) => id === undefined)) {
    return { error: `correct_answer "${raw}" does not match the option ids` };
  }
  return { answer: [...new Set(resolved as string[])].sort().join(",") };
}

/** Validates the WHOLE file; callers must import nothing if there are errors. */
export function validateImport(raw: string, syllabusCodes: { has(code: string): boolean }): ValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return { valid: [], errors: [{ row: 0, message: `Invalid JSON: ${(e as Error).message}` }] };
  }
  if (!Array.isArray(parsed)) {
    return { valid: [], errors: [{ row: 0, message: "Top level must be an array of question objects." }] };
  }

  const valid: ImportRow[] = [];
  const errors: ValidationResult["errors"] = [];

  parsed.forEach((r, i) => {
    const row = r as ImportRow;
    const fail = (message: string) => { errors.push({ row: i + 1, message }); };

    if (!row?.question_text?.trim()) return fail("question_text is required");
    if (row.syllabus_code && !syllabusCodes.has(row.syllabus_code)) {
      return fail(`unknown syllabus_code "${row.syllabus_code}"`);
    }
    if (row.question_type && !VALID_TYPES.includes(row.question_type)) {
      return fail(`question_type must be one of ${VALID_TYPES.join(", ")}`);
    }
    if (row.difficulty && !VALID_DIFFICULTY.includes(row.difficulty)) {
      return fail("difficulty must be easy | medium | hard");
    }
    const type = row.question_type ?? "mcq";
    if ((type === "mcq" || type === "multi_correct") && (!row.options || row.options.length < 2)) {
      return fail(`${type} needs at least 2 options`);
    }
    // A question with no answer can never be graded, so it is not importable.
    if (!row.correct_answer?.toString().trim()) return fail("correct_answer is required");

    if (row.is_pyq) {
      if (!Number.isInteger(row.pyq_year)) return fail("a previous year question needs pyq_year");
      if (!isOfficialSource(row.source)) {
        return fail("a previous year question needs source: the https link to the official paper");
      }
    } else if (row.pyq_year != null || row.pyq_session) {
      return fail("pyq_year / pyq_session are only for rows with is_pyq: true");
    }

    const result = normaliseAnswer(row, type);
    if ("error" in result) return fail(result.error);
    valid.push({ ...row, correct_answer: result.answer });
  });

  return { valid, errors };
}
