import { cn } from "@/lib/utils";

/**
 * BRAND LOGO
 * ==========
 * The single source of truth for how the "StudyBudieai" logo is rendered.
 *
 * The logo is the "sb" app icon (an SVG in /public/brand) next to a live-text
 * wordmark. The wordmark stays as real text rather than artwork: it is crisp
 * at every density, readable to screen readers and search engines, and set in
 * Sora ExtraBold, the same face the exported logo files are outlined from.
 *
 * Full logo files (light and dark, with and without the tagline) live in
 * /public/brand for use outside the app.
 */

const SIZES = {
  sm: { text: "text-lg", icon: "h-7 w-7", gap: "gap-2", spark: "h-2.5 w-2.5" },
  md: { text: "text-xl md:text-2xl", icon: "h-8 w-8 md:h-9 md:w-9", gap: "gap-2.5", spark: "h-3 w-3" },
  lg: { text: "text-2xl md:text-3xl", icon: "h-9 w-9 md:h-11 md:w-11", gap: "gap-3", spark: "h-3 w-3 md:h-3.5 md:w-3.5" },
  xl: { text: "text-3xl md:text-4xl", icon: "h-11 w-11 md:h-12 md:w-12", gap: "gap-3", spark: "h-3.5 w-3.5 md:h-4 md:w-4" },
} as const;

type BrandSize = keyof typeof SIZES;

/** The square "sb" app icon on its own (collapsed sidebar, avatars, etc). */
export const BrandIcon = ({ className }: { className?: string }) => (
  <img
    src="/brand/logo-icon.svg"
    alt=""
    aria-hidden="true"
    draggable={false}
    className={cn("shrink-0 select-none", className)}
  />
);

/** The four-point spark that sits over the end of the wordmark. */
const Spark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("shrink-0", className)}>
    <path
      d="M32 2Q36.8 27.2 62 32Q36.8 36.8 32 62Q27.2 36.8 2 32Q27.2 27.2 32 2Z"
      fill="#2FA8FF"
    />
  </svg>
);

interface BrandMarkProps {
  /** Visual scale. Defaults to "md". */
  size?: BrandSize;
  /**
   * Use on dark backgrounds (landing hero, footer, sidebar, auth panel).
   * Light mode inherits the current text colour instead.
   */
  onDark?: boolean;
  /** Hide the "sb" icon and show the wordmark alone. */
  hideIcon?: boolean;
  className?: string;
}

const BrandMark = ({ size = "md", onDark = false, hideIcon = false, className }: BrandMarkProps) => {
  const s = SIZES[size];
  return (
    <span
      className={cn("inline-flex items-center whitespace-nowrap select-none", s.gap, className)}
      aria-label="StudyBudieai"
      role="img"
    >
      {!hideIcon && <BrandIcon className={s.icon} />}
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex items-start font-display font-extrabold tracking-tight leading-none",
          s.text,
          onDark ? "text-white" : "text-[#0A1033] dark:text-white"
        )}
      >
        StudyBudie
        {/* The accent carries the brand gradient and keeps "ai" visually distinct. */}
        <span
          className={cn(
            "bg-gradient-to-br bg-clip-text text-transparent",
            onDark ? "from-[#38BDF8] to-[#3B82F6]" : "from-[#2FA8FF] to-[#1D4ED8]"
          )}
        >
          ai
        </span>
        <Spark className={cn("-mt-1.5 -ml-0.5", s.spark)} />
      </span>
    </span>
  );
};

export default BrandMark;
