/**
 * The PDF.js worker, served from our own domain.
 *
 * It used to be downloaded from unpkg.com at runtime and executed, so a
 * compromised or unreachable CDN would have run foreign code in the page or
 * broken PDF upload. Bundling it also keeps it on the installed version.
 */
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

export async function loadPdfjs() {
  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjsLib;
}

/**
 * The selectable text of a PDF, one block per page. Empty for a scan. Throws
 * when the file cannot be opened (damaged or password-protected).
 */
export async function readPdfText(file: File): Promise<{ text: string; pages: number }> {
  const pdfjsLib = await loadPdfjs();
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const parts: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    try {
      const content = await (await pdf.getPage(n)).getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (text) parts.push(`--- Page ${n} ---\n${text}`);
    } catch (err) {
      console.warn(`[PDF] Error on page ${n}:`, err);
    }
  }
  return { text: parts.join("\n\n"), pages: pdf.numPages };
}
