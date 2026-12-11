'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/ui/Icon';

const colors = ['var(--accent)', 'var(--success)', 'var(--warning)', '#e7a1b0', '#7cc4e8'];

/** A short checkmark burst after submitting. Skipped entirely under reduced motion. */
export function Celebration({ play }: { play: boolean }) {
  const reduce = useReducedMotion();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!play || reduce) return;
    setShow(true);
    const t = window.setTimeout(() => setShow(false), 1600);
    return () => window.clearTimeout(t);
  }, [play, reduce]);

  return (
    <AnimatePresence>
      {show ? (
        <motion.div
          className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          aria-hidden
        >
          <div className="relative">
            {Array.from({ length: 18 }).map((_, i) => {
              const angle = (i / 18) * Math.PI * 2;
              const dist = 90 + (i % 3) * 30;
              return (
                <motion.span
                  key={i}
                  className="absolute left-1/2 top-1/2 h-2.5 w-2.5 rounded-sm"
                  style={{ background: colors[i % colors.length] }}
                  initial={{ x: 0, y: 0, scale: 0, rotate: 0 }}
                  animate={{ x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, scale: [0, 1, 0.6], rotate: 180, opacity: [1, 1, 0] }}
                  transition={{ duration: 1.1, ease: 'easeOut' }}
                />
              );
            })}
            <motion.span
              className="flex h-20 w-20 items-center justify-center rounded-full bg-success text-white shadow-pop"
              initial={{ scale: 0 }}
              animate={{ scale: [0, 1.15, 1] }}
              transition={{ duration: 0.5 }}
            >
              <Icon name="check" size={40} strokeWidth={3} />
            </motion.span>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
