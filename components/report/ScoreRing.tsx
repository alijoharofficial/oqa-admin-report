'use client';

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { useEffect } from 'react';
import { ringTone } from '@/lib/report';

const toneColor = {
  success: 'var(--success)',
  warning: 'var(--warning)',
  danger: 'var(--danger)',
  muted: 'var(--locked)',
};

/** Animated circular score. Counts up on load and tweens on every change. */
export function ScoreRing({
  value,
  label,
  size = 160,
  ariaLabel,
  thresholds,
}: {
  value: number | null;
  label?: string;
  size?: number;
  /** Overrides the default "Session score …" label. */
  ariaLabel?: string;
  /** Colour bands; defaults to the class-score bands in scoringConfig.ring. */
  thresholds?: { green: number; amber: number };
}) {
  const reduce = useReducedMotion();
  const stroke = size < 140 ? 10 : 12;
  const big = size >= 140;
  const tiny = size < 100;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const mv = useMotionValue(0);
  const offset = useTransform(mv, (v) => circumference * (1 - Math.max(0, Math.min(5, v)) / 5));
  const text = useTransform(mv, (v) => v.toFixed(2));
  const tone = thresholds
    ? value === null
      ? 'muted'
      : value >= thresholds.green
        ? 'success'
        : value >= thresholds.amber
          ? 'warning'
          : 'danger'
    : ringTone(value);

  useEffect(() => {
    const target = value ?? 0;
    if (reduce) {
      mv.set(target);
      return;
    }
    const controls = animate(mv, target, { duration: 0.9, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [value, reduce, mv]);

  return (
    <div className="flex flex-col items-center">
      <div
        className="relative"
        style={{ width: size, height: size }}
        role="img"
        aria-label={ariaLabel ?? (value === null ? 'This session is not scored' : `Session score ${value.toFixed(2)} out of 5${label ? `, ${label}` : ''}`)}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bg-soft)" strokeWidth={stroke} />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={toneColor[tone]}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            style={{ strokeDashoffset: offset }}
            className="transition-[stroke] duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
          {value === null ? (
            <span className="font-serif text-2xl font-semibold text-muted">N/A</span>
          ) : (
            <>
              <motion.span className={`font-serif font-semibold leading-none tabular-nums text-ink ${big ? 'text-[40px]' : tiny ? 'text-[22px]' : 'text-[30px]'}`}>
                {text}
              </motion.span>
              {tiny ? null : <span className="mt-1 text-xs text-muted">out of 5</span>}
            </>
          )}
        </div>
      </div>
      {label ? <p className="mt-2 max-w-[12rem] text-center text-xs font-medium text-warn-ink">{label}</p> : null}
    </div>
  );
}
