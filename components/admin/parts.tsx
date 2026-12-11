'use client';

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { useEffect, type KeyboardEvent, type ReactNode } from 'react';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import type { AdminHelpId } from '@/lib/admin/helpTexts';
import { useAdmin } from './AdminContext';

/** Small muted ⓘ, same component and style as the teacher and monitor pages. Texts come from the active config. */
export function AdminInfoTip({
  id,
  label,
  align = 'start',
  side = 'bottom',
  className,
  onDark,
}: {
  id: AdminHelpId;
  label: string;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom';
  className?: string;
  onDark?: boolean;
}) {
  const { help } = useAdmin();
  return (
    <Tooltip
      label={`What is ${label}?`}
      align={align}
      side={side}
      wide
      autoFlip
      className={cn('shrink-0 align-middle', className)}
      content={help(id)
        .split('\n')
        .map((l, i) => (
          <span key={i} className="block whitespace-normal text-left font-normal normal-case tracking-normal">
            {l}
          </span>
        ))}
    >
      <Icon name="info" size={13} className={onDark ? 'text-white/70 transition hover:text-white' : 'text-muted transition hover:text-ink'} />
    </Tooltip>
  );
}

/** Colour band for a 0–5 score (class score bands by default). */
export function scoreTone(v: number | null, bands = { green: 4.5, amber: 4 }): ChipTone {
  if (v === null) return 'locked';
  if (v >= bands.green) return 'success';
  if (v >= bands.amber) return 'warning';
  return 'danger';
}

export function ScoreBadge({ value, bands, provisional, className }: { value: number | null; bands?: { green: number; amber: number }; provisional?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      <Chip tone={scoreTone(value, bands)} size="sm" className="tabular-nums">
        {value === null ? 'N/A' : value.toFixed(2)}
      </Chip>
      {provisional ? (
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted" title="Provisional">
          prov.
        </span>
      ) : null}
    </span>
  );
}

/** Counts up to a number (respects reduced motion). */
export function CountUp({ value, digits = 2, suffix = '' }: { value: number | null; digits?: number; suffix?: string }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => `${v.toFixed(digits)}${suffix}`);
  useEffect(() => {
    if (value === null) return;
    if (reduce) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration: 0.9, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [value, reduce, mv]);
  if (value === null) return <span>—</span>;
  return <motion.span className="tabular-nums">{text}</motion.span>;
}

export function Sparkline({ values, width = 84, height = 24, label }: { values: number[]; width?: number; height?: number; label: string }) {
  if (values.length < 2) return <span className="text-xs text-muted">—</span>;
  const min = Math.min(1, ...values);
  const max = 5;
  const x = (i: number) => (i / (values.length - 1)) * (width - 4) + 2;
  const y = (v: number) => height - 2 - ((v - min) / (max - min || 1)) * (height - 4);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = values[values.length - 1]!;
  const first = values[0]!;
  const color = last >= first ? 'var(--success)' : 'var(--danger)';
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="overflow-visible">
      <path d={d} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(values.length - 1)} cy={y(last)} r={2.5} fill={color} />
    </svg>
  );
}

/** "4.10 → 3.65" with colour for the direction. */
export function BeforeAfter({ before, after, digits = 2, label }: { before: number | null; after: number | null; digits?: number; label: string }) {
  const changed = before !== null && after !== null && Math.abs(before - after) > 0.004;
  const down = changed && after! < before!;
  return (
    <span className="inline-flex items-baseline gap-1.5 tabular-nums" aria-label={`${label}: ${before?.toFixed(digits) ?? 'N/A'} before, ${after?.toFixed(digits) ?? 'N/A'} after`}>
      <span className={cn(changed && 'text-muted line-through decoration-1')}>{before === null ? 'N/A' : before.toFixed(digits)}</span>
      <Icon name="arrowRight" size={13} className="self-center text-muted" />
      <motion.span
        key={after ?? 'na'}
        initial={{ opacity: 0.4, y: -3 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn('font-semibold', changed ? (down ? 'text-danger' : 'text-success') : 'text-ink')}
      >
        {after === null ? 'N/A' : after.toFixed(digits)}
      </motion.span>
    </span>
  );
}

export function EmptyState({ icon = 'checkCircle', title, text }: { icon?: 'checkCircle' | 'info' | 'list'; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-card border border-dashed border-line-strong bg-card/60 px-6 py-10 text-center">
      <Icon name={icon} size={26} className="text-success" />
      <p className="font-serif text-lg font-semibold">{title}</p>
      {text ? <p className="max-w-sm text-sm text-muted">{text}</p> : null}
    </div>
  );
}

/** A table whose rows open a drawer: clickable, focusable, Enter/Space to open, pulses when highlighted. */
export function DataTable({ label, head, children, className }: { label: string; head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto rounded-card border border-line bg-card shadow-card', className)}>
      <table className="w-full min-w-[56rem] border-collapse text-left text-sm" aria-label={label}>
        <thead>
          <tr className="border-b border-line bg-soft/50 text-xs font-medium text-muted">
            {head.map((h, i) => (
              <th key={i} scope="col" className="whitespace-nowrap px-3 py-2.5 font-medium first:pl-4 last:pr-4">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Row({ id, onOpen, children, label, muted }: { id: string; onOpen: () => void; children: ReactNode; label: string; muted?: boolean }) {
  const { highlight } = useAdmin();
  const onKey = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen();
    }
  };
  return (
    <tr
      tabIndex={0}
      aria-label={label}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button, a, input, select')) return;
        onOpen();
      }}
      onKeyDown={onKey}
      className={cn(
        'cursor-pointer border-b border-line transition-colors last:border-0 hover:bg-soft/60 focus-visible:bg-accent-soft/40 focus-visible:outline-none',
        muted && 'text-muted',
        highlight.has(id) && 'row-pulse',
      )}
    >
      {children}
    </tr>
  );
}

export function Td({ children, className }: { children: ReactNode; className?: string }) {
  return <td className={cn('px-3 py-2.5 align-middle first:pl-4 last:pr-4', className)}>{children}</td>;
}

/** Pill filter row (same look as the monitor queue filters). */
export function FilterPills<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; count?: number }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition',
              on ? 'border-ink bg-ink text-white' : 'border-line-strong bg-card text-ink hover:bg-soft',
            )}
          >
            {o.label}
            {o.count !== undefined ? <span className={cn('tabular-nums', on ? 'text-white/70' : 'text-muted')}>{o.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function SectionTitle({ title, info, meta, as: As = 'h2' }: { title: ReactNode; info?: ReactNode; meta?: ReactNode; as?: 'h2' | 'h3' }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <As className={cn('flex items-center gap-1.5 font-serif font-semibold leading-tight text-ink', As === 'h2' ? 'text-xl' : 'text-lg')}>
        {title}
        {info}
      </As>
      {meta ? <div className="flex flex-wrap items-center gap-2 text-sm">{meta}</div> : null}
    </div>
  );
}

/** Labelled form field. */
export function Field({ label, children, hint, htmlFor, required }: { label: ReactNode; children: ReactNode; hint?: ReactNode; htmlFor?: string; required?: boolean }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
        {label}
        {required ? <span className="ml-0.5 text-danger" aria-hidden>*</span> : null}
      </label>
      {children}
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export const inputClass =
  'h-10 w-full rounded-[10px] border border-line-strong bg-card px-3 text-sm text-ink transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25';

export function when(iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', ...opts }).format(new Date(iso));
}

export function hoursText(h: number): string {
  if (h < 1) return `${Math.max(0, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.floor(h)} hr${Math.floor(h) === 1 ? '' : 's'}${h % 1 >= 0.25 ? ` ${Math.round((h % 1) * 60)} min` : ''}`;
  return `${Math.round(h / 24)} days`;
}

export const pkr = (n: number) => `${new Intl.NumberFormat('en-US').format(n)} PKR`;
