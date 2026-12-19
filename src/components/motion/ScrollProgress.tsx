import { motion, useReducedMotion, useScroll, useSpring } from "framer-motion";

/**
 * Thin progress bar pinned to the top of long marketing pages. Purely
 * decorative (aria-hidden). useSpring ignores MotionConfig's reducedMotion, so
 * the raw scroll value is used directly for visitors who asked for less motion.
 */
const ScrollProgress = () => {
  const { scrollYProgress } = useScroll();
  const reduced = useReducedMotion();
  const smooth = useSpring(scrollYProgress, { stiffness: 140, damping: 30, restDelta: 0.001 });
  const scaleX = reduced ? scrollYProgress : smooth;
  return (
    <motion.div
      aria-hidden
      style={{ scaleX }}
      className="fixed inset-x-0 top-0 z-[60] h-[3px] origin-left bg-gradient-to-r from-primary via-[#29ABE2] to-cta"
    />
  );
};

export default ScrollProgress;
