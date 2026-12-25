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
