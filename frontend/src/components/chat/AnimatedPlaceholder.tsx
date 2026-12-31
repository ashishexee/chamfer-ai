import { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PLACEHOLDER_PROMPTS } from '@/lib/constants';

export function AnimatedPlaceholder({ visible, className }: { visible: boolean; className?: string }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!visible) return;
    const interval = setInterval(() => {
      setIndex(prev => (prev + 1) % PLACEHOLDER_PROMPTS.length);
    }, 3000);
    return () => clearInterval(interval);
  }, [visible]);

  if (!visible) return null;

  return (
    <div className={className || "absolute left-4 top-4 pointer-events-none select-none"}>
      <AnimatePresence mode="wait">
        <motion.span
          key={index}
          className="text-[13px] leading-[20px] tracking-[0.005em] text-white/40"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.3 }}
        >
          {PLACEHOLDER_PROMPTS[index]}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}
