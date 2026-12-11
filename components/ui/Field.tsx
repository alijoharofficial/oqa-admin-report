'use client';

import { forwardRef, type SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from './Icon';

const control =
  'h-10 w-full rounded-[10px] border border-line-strong bg-card px-3 text-sm text-ink transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:bg-soft disabled:text-muted';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(
  function Select({ className, invalid, children, ...rest }, ref) {
    return (
      <span className="relative block">
        <select
          ref={ref}
          aria-invalid={invalid || undefined}
          className={cn(control, 'appearance-none pr-9', invalid && 'border-danger ring-2 ring-danger/20', className)}
          {...rest}
        >
          {children}
        </select>
        <Icon
          name="chevronDown"
          size={16}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
        />
      </span>
    );
  },
);

/** Number stepper with − / + buttons. */
export function Stepper({
  value,
  onChange,
  min,
  max,
  label,
  disabled,
  id,
}: {
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  label: string;
  disabled?: boolean;
  id?: string;
}) {
  const set = (n: number) => onChange(Math.min(max, Math.max(min, n)));
  const btn =
    'inline-flex h-10 w-9 shrink-0 items-center justify-center text-muted transition hover:bg-soft hover:text-ink disabled:opacity-40';
  return (
    <div
      className={cn(
        'inline-flex h-10 items-center overflow-hidden rounded-[10px] border border-line-strong bg-card focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25',
        disabled && 'bg-soft',
      )}
    >
      <button type="button" className={btn} onClick={() => set(value - 1)} disabled={disabled || value <= min} aria-label={`Decrease ${label}`}>
        <Icon name="minus" size={16} />
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        className="h-full w-11 border-x border-line bg-transparent text-center text-sm font-medium tabular-nums text-ink focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        value={value}
        min={min}
        max={max}
        aria-label={label}
        disabled={disabled}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n) && e.target.value !== '') set(Math.round(n));
        }}
      />
      <button type="button" className={btn} onClick={() => set(value + 1)} disabled={disabled || value >= max} aria-label={`Increase ${label}`}>
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  id,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'inline-flex h-9 items-center gap-2 rounded-full text-sm font-medium text-ink disabled:opacity-60',
      )}
    >
      <span
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors',
          checked ? 'bg-accent' : 'bg-line-strong',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-[22px]' : 'translate-x-0.5',
          )}
        />
      </span>
      {checked ? 'Yes' : 'No'}
    </button>
  );
}

export function TextArea({
  value,
  onChange,
  max,
  label,
  rows = 3,
  id,
  invalid,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  max: number;
  label: string;
  rows?: number;
  id?: string;
  invalid?: boolean;
  placeholder?: string;
}) {
  return (
    <div>
      <textarea
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={value}
        maxLength={max}
        rows={rows}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'w-full resize-none rounded-[10px] border border-line-strong bg-card px-3 py-2.5 text-sm text-ink transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25',
          invalid && 'border-danger ring-2 ring-danger/20',
        )}
      />
      <p className="mt-1 text-right text-xs text-muted" aria-live="polite">
        {value.length}/{max}
      </p>
    </div>
  );
}
