import { motion } from "framer-motion";
import { Outlet, useLocation } from "react-router-dom";

const pageVariants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
};

/** `fill`: take exactly the height the layout gives, instead of growing with the page. */
export default function PageTransition({ fill = false }: { fill?: boolean }) {
  const { pathname } = useLocation();

  return (
    <motion.div
      key={pathname}
      variants={pageVariants}
      initial="initial"
      animate="animate"
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      className={fill ? "flex-1 min-h-[320px]" : "min-h-full"}
    >
      <Outlet />
    </motion.div>
  );
}
