import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A soft glow that follows the pointer inside its box. The position is written
 * to CSS variables on pointermove (no React re-render per frame), and touch
 * devices never fire it, so it costs nothing on phones.
 */
const Spotlight = ({ children, className }: { children: ReactNode; className?: string }) => {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        ref.current.style.setProperty("--spot-x", `${e.clientX - r.left}px`);
        ref.current.style.setProperty("--spot-y", `${e.clientY - r.top}px`);
      }}
      className={cn("spotlight relative", className)}
    >
      {children}
    </div>
  );
};

export default Spotlight;
