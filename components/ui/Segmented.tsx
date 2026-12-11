'use client';

import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Icon, type IconName } from './Icon';

export interface SegmentOption<T extends string | number> {
  value: T;
  label: ReactNode;
  icon?: IconName;
  /** Colour when selected. */
  tone?: 'accent' | 'success' | 'danger' | 'warning';
}

const selectedTone = {
  accent: 'bg-accent text-white border-accent',
  success: 'bg-success text-white border-success',
  danger: 'bg-danger text-white border-danger',
  warning: 'bg-warn text-white border-warn',
};

/**
 * Radio-group of pill buttons (Confirm / Reject, Low / Medium / High, 1–5).
 * Arrow keys move between options, as in the teacher page's tabs.
 */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  disabled,
  size = 'md',
  className,
  onFocus,
}: {
  options: SegmentOption<T>[];
  value: T | undefined;
  onChange: (v: T) => void;
  label: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  onFocus?: () => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = options.findIndex((o) => o.value === value);

  const onKey = (e: KeyboardEvent, i: number) => {
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % options.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + options.length) % options.length;
    if (next < 0) return;
    e.preventDefault();
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-label={label} className={cn('flex flex-wrap gap-1.5', className)} onFocus={onFocus}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on || (current < 0 && i === 0) ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-full border font-medium transition duration-150',
              'hover:-translate-y-px active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60',
              size === 'sm' ? 'h-8 min-w-8 px-3 text-xs' : 'h-9 min-w-9 px-3.5 text-sm',
              on ? selectedTone[o.tone ?? 'accent'] : 'border-line-strong bg-card text-ink hover:bg-soft',
            )}
          >
            {o.icon ? <Icon name={o.icon} size={size === 'sm' ? 13 : 15} /> : null}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
