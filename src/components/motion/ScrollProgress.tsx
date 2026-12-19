import { motion, useScroll, useSpring } from "framer-motion";

/**
 * Thin progress bar pinned to the top of long marketing pages. Purely
 * decorative (aria-hidden); MotionConfig reducedMotion="user" in App.tsx turns
 * the spring into an instant jump for visitors who asked for less motion.
 */
const ScrollProgress = () => {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 30, restDelta: 0.001 });
  return (
    <motion.div
      aria-hidden
      style={{ scaleX }}
      className="fixed inset-x-0 top-0 z-[60] h-[3px] origin-left bg-gradient-to-r from-primary via-[#29ABE2] to-cta"
    />
  );
};

export default ScrollProgress;
