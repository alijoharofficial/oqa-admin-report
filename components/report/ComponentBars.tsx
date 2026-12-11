'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/cn';
import { componentLabels, ringTone, type ComponentId, type ComponentResult } from '@/lib/report';

const barColor = { success: 'bg-success', warning: 'bg-warn', danger: 'bg-danger', muted: 'bg-locked' };

/** One compact row per component: name and weight, slim bar, score. Each opens the receipt. */
export function ComponentBars({
  components,
  onOpen,
}: {
  components: ComponentResult[];
  onOpen: (id: ComponentId) => void;
}) {
  const reduce = useReducedMotion();
  return (
    <ul className="-mx-2" aria-label="Score by part">
      {components.map((c, i) => {
        const lost = c.deductions.length > 0;
        return (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onOpen(c.id)}
              className="grid w-full grid-cols-[8.75rem_minmax(0,1fr)_2rem] items-center gap-3 rounded-lg px-2 py-1.5 text-left transition hover:bg-soft"
              aria-label={`${componentLabels[c.id]}: ${c.score} out of 5, counts for ${Math.round(c.weight * 100)}%. See why`}
            >
              <span className="truncate text-[13px] text-ink">
                {componentLabels[c.id]}
                <span className="ml-1 text-[11px] text-muted">{Math.round(c.weight * 100)}%</span>
              </span>
              <span className="block h-1.5 overflow-hidden rounded-full bg-soft">
                <motion.span
                  className={cn('block h-full rounded-full', barColor[ringTone(c.score)])}
                  initial={reduce ? false : { width: 0 }}
                  animate={{ width: `${(c.score / 5) * 100}%` }}
                  transition={{ duration: reduce ? 0 : 0.7, delay: reduce ? 0 : 0.15 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}
                />
              </span>
              <span className={cn('text-right text-[13px] font-semibold tabular-nums', lost ? 'text-ink' : 'text-success')}>
                {c.score.toFixed(1)}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
