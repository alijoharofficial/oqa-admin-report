'use client';

import { Icon } from '@/components/ui/Icon';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { monitorHelpTexts, type MonitorHelpId } from '@/lib/monitor/helpTexts';

/**
 * Small muted ⓘ after a label, using the shared Tooltip (hover on desktop,
 * tap on touch, closes on outside click / Esc, keyboard focusable).
 * Texts come from monitorHelpTexts.
 */
export function InfoTip({
  id,
  label,
  align = 'start',
  side = 'bottom',
  onDark = false,
  className,
}: {
  id: MonitorHelpId;
  /** Used in the accessible name: "What is {label}?" */
  label: string;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom';
  onDark?: boolean;
  className?: string;
}) {
  const lines = monitorHelpTexts[id].split('\n');
  return (
    <Tooltip
      label={`What is ${label}?`}
      align={align}
      side={side}
      wide
      autoFlip
      className={cn('shrink-0 align-middle', className)}
      content={lines.map((l, i) => (
        <span key={i} className="block whitespace-normal text-left font-normal normal-case tracking-normal">
          {l}
        </span>
      ))}
    >
      <Icon
        name="info"
        size={13}
        className={onDark ? 'text-white/70 transition hover:text-white' : 'text-muted transition hover:text-ink'}
      />
    </Tooltip>
  );
}
