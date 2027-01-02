import { useEffect, useRef, type RefObject } from "react";
import { imageFromClipboard } from "@/lib/imageUtils";

/**
 * Calls onImage when the student pastes an image. Listens on the page, so it
 * works even when the question box is not focused; a paste into any other
 * field is left alone.
 */
export function usePastedImage(
  questionBox: RefObject<HTMLInputElement>,
  onImage: (file: File) => void,
) {
  const handler = useRef(onImage);
  useEffect(() => {
    handler.current = onImage;
  });

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const field = (e.target as Element | null)?.closest?.("input, textarea, [contenteditable='true']");
      if (field && field !== questionBox.current) return;
      const file = imageFromClipboard(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      handler.current(file);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [questionBox]);
}
