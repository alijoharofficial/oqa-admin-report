import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Icon, type IconName } from './Icon';

export type ChipTone = 'neutral' | 'auto' | 'warning' | 'danger' | 'success' | 'accent' | 'locked';

const tones: Record<ChipTone, string> = {
  neutral: 'bg-soft text-ink border-line',
  auto: 'bg-accent-soft text-accent border-transparent',
  warning: 'bg-warn-bg text-warn-ink border-transparent',
  danger: 'bg-danger-soft text-danger border-transparent',
  success: 'bg-success-soft text-success border-transparent',
  accent: 'bg-accent text-white border-transparent',
  locked: 'bg-soft text-muted border-line',
};

export function Chip({
  tone = 'neutral',
  icon,
  children,
  className,
  size = 'md',
  wrap = false,
}: {
  tone?: ChipTone;
  icon?: IconName;
  children: ReactNode;
  className?: string;
  size?: 'sm' | 'md';
  /** Allow long text to wrap (default chips stay on one line). */
  wrap?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 border font-medium',
        wrap ? 'rounded-2xl text-left' : 'whitespace-nowrap rounded-full',
        size === 'sm' ? 'px-2 py-0.5 text-[11px] leading-4' : 'px-2.5 py-1 text-xs',
        tones[tone],
        className,
      )}
    >
      {icon ? <Icon name={icon} size={size === 'sm' ? 12 : 14} /> : null}
      {children}
    </span>
  );
}

/** The small "Auto" badge shown next to every system-filled value. */
export function AutoBadge() {
  return (
    <Chip tone="auto" size="sm" className="uppercase tracking-wide">
      Auto
    </Chip>
  );
}
