/**
 * PREVIOUS YEAR QUESTIONS (PYQs)
 *
 * Exam papers are copyrighted, so the bank does not copy their text. Each PYQ
 * is a pointer: year, question number, page, topic and a link to the official
 * paper, with the official answer kept server-side like any other answer.
 */

/** Every pointer's question_text starts with this; there is no other marker. */
export const PAPER_POINTER_PREFIX = "Solve this from the official paper:";

/** PostgREST pattern, for screens that need questions answerable in place. */
export const PAPER_POINTER_LIKE = `${PAPER_POINTER_PREFIX}%`;

export function isPaperPointer(questionText: string): boolean {
  return questionText.startsWith(PAPER_POINTER_PREFIX);
}

/** The badge shown on a real previous year question, e.g. "PYQ 2026 · CS Paper 1". */
export function pyqLabel(q: { pyq_year: number | null; pyq_session: string | null }): string {
  return `PYQ ${q.pyq_year ?? ""}${q.pyq_session ? ` · ${q.pyq_session}` : ""}`.trim();
}

/** Exam bodies' own domains: IITs/IISc for GATE, NTA and its file host for JEE and NEET. */
const OFFICIAL_HOSTS = [
  /(^|\.)iit[a-z]+\.ac\.in$/,
  /(^|\.)iisc\.(ac\.in|ernet\.in)$/,
  /(^|\.)nta\.(ac|nic)\.in$/,
  /^cdnbbsr\.s3waas\.gov\.in$/,
];

export function isOfficialSource(source: string | null | undefined): boolean {
  try {
    const url = new URL(source ?? "");
    return url.protocol === "https:" && OFFICIAL_HOSTS.some((h) => h.test(url.hostname));
  } catch {
    return false;
  }
}
