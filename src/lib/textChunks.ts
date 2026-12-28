/** Split long text for the AI, breaking at a line or sentence end where it can. */
export function splitIntoChunks(text: string, chunkSize = 8000, overlap = 400): string[] {
  if (text.length <= chunkSize) return [text];
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + chunkSize, text.length);
    if (end < text.length) {
      const slice = text.substring(start, end);
      const lastBreak = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf(". "));
      if (lastBreak > chunkSize * 0.5) end = start + lastBreak + 1;
    }
    chunks.push(text.substring(start, end));
    if (end >= text.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

/** Evenly spaced pieces, first and last included, when there are too many to send. */
export function selectChunksForCoverage(chunks: string[], maxChunks: number): string[] {
  if (chunks.length <= maxChunks) return chunks;

  const selected: string[] = [];
  const used = new Set<number>();

  for (let i = 0; i < maxChunks; i++) {
    const index = Math.round((i * (chunks.length - 1)) / Math.max(1, maxChunks - 1));
    if (!used.has(index)) {
      used.add(index);
      selected.push(chunks[index]);
    }
  }

  return selected;
}
