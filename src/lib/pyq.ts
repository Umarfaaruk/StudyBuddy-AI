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
