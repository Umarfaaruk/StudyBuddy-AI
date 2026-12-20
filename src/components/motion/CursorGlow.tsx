import { useEffect, useRef } from "react";
import usePrefersReducedMotion from "@/hooks/usePrefersReducedMotion";

/**
 * A soft blue glow that trails the mouse across the whole app, so white areas
 * get the same light-blue halo the dark hero has (see Spotlight.tsx).
 *
 * - The glow eases toward the pointer every animation frame, so it glides
 *   instead of snapping. Position is written straight to the element's
 *   transform: no React re-render per frame.
 * - It hides over `.spotlight` boxes (the hero already has its own glow) and
 *   when the pointer leaves the window. Scrolling re-checks what is under the
 *   still pointer, so the glow fades in/out as the hero scrolls past.
 * - Mouse only: touch and pen never show it. With the OS "reduce motion"
 *   setting on (common on Windows laptops with animation effects turned off)
 *   it still shows, but sticks to the pointer instead of gliding, since it
 *   only moves when the user moves the mouse. Re-checked live.
 */
const SIZE = 480;

const CursorGlow = () => {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.opacity = "0";
    const ease = reducedMotion ? 1 : 0.14;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    let targetX = -SIZE, targetY = -SIZE, x = targetX, y = targetY;
    let frame = 0;
    let started = false;
    let inside = false;

    const tick = () => {
      x += (targetX - x) * ease;
      y += (targetY - y) * ease;
      el.style.transform = `translate3d(${x - SIZE / 2}px, ${y - SIZE / 2}px, 0)`;
      frame = Math.abs(targetX - x) + Math.abs(targetY - y) > 0.3 ? requestAnimationFrame(tick) : 0;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      targetX = e.clientX;
      targetY = e.clientY;
      if (!started) {
        // First move: appear where the mouse is, without gliding in from a corner.
        x = targetX;
        y = targetY;
        started = true;
      }
      inside = true;
      updateVisibility(e.target as Element | null);
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const updateVisibility = (under: Element | null) => {
      el.style.opacity = inside && !under?.closest?.(".spotlight") ? "1" : "0";
    };
    // The pointer stays still while the page scrolls under it, so look again
    // at what is beneath it now (e.g. the hero sliding into view).
    const onScroll = () => {
      if (started && inside) updateVisibility(document.elementFromPoint(targetX, targetY));
    };
    const onLeave = () => {
      inside = false;
      el.style.opacity = "0";
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll, { capture: true });
      document.documentElement.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(frame);
      el.style.opacity = "0";
    };
  }, [reducedMotion]);

  return (
    <div
      ref={ref}
      aria-hidden
      className="cursor-glow"
      style={{ width: SIZE, height: SIZE }}
    />
  );
};

export default CursorGlow;
