import { useEffect, useRef } from "react";

/**
 * A soft blue glow that trails the mouse across the whole app, so white areas
 * get the same light-blue halo the dark hero has (see Spotlight.tsx).
 *
 * - The glow eases toward the pointer every animation frame, so it glides
 *   instead of snapping. Position is written straight to the element's
 *   transform: no React re-render per frame.
 * - It hides over `.spotlight` boxes (the hero already has its own glow) and
 *   when the pointer leaves the window.
 * - Mouse only: touch and pen never show it, and it stays off for people who
 *   ask the OS to reduce motion.
 */
const SIZE = 440;
const EASE = 0.14;

const CursorGlow = () => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    let targetX = -SIZE, targetY = -SIZE, x = targetX, y = targetY;
    let frame = 0;
    let started = false;

    const tick = () => {
      x += (targetX - x) * EASE;
      y += (targetY - y) * EASE;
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
      const overHero = (e.target as Element | null)?.closest?.(".spotlight");
      el.style.opacity = overHero ? "0" : "1";
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const onLeave = () => { el.style.opacity = "0"; };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(frame);
    };
  }, []);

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
