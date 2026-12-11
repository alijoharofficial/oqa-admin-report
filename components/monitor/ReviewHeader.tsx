'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { cn } from '@/lib/cn';
import { monitorConfig, reviewTypeLabels } from '@/lib/monitor';
import { clockRange, countdown, dayLabel } from '@/lib/report/time';
import { InfoTip } from './InfoTip';
import { ShortcutsPopover } from './ShortcutsPopover';
import { useReview } from './ReviewContext';

const HOUR = 3_600_000;

/** "Review within 3h 12m" (4 hrs after class) or "Decide within 42m" (red flags, 1 hr). Amber, then red. */
export function ReviewDeadline() {
  const { now, classEnd, readOnly, state } = useReview();
  if (readOnly)
    return (
      <Chip tone="success" icon="checkCircle">
        Review sent
      </Chip>
    );
  const t = monitorConfig.timeliness;
  const flagsOpen = state.ms.redFlags.some((f) => !state.draft.redFlags[f.id]?.verdict);
  const deadline = classEnd + (flagsOpen ? t.redFlagDecideWithinHours : t.reviewWithinHours) * HOUR;
  const left = deadline - now;
  const verb = flagsOpen ? 'Decide within' : 'Review within';
  if (left <= 0)
    return (
      <span role="timer" aria-live="off">
        <Chip tone="danger" icon="clock">
          {flagsOpen ? 'Red flag decision overdue' : 'Overdue'} by {countdown(-left)}
        </Chip>
      </span>
    );
  const mins = left / 60_000;
  const [amber, red] = flagsOpen ? [20, 10] : [60, 20];
  const tone: ChipTone = mins < red ? 'danger' : mins < amber ? 'warning' : 'neutral';
  return (
    <span role="timer" aria-live="off" aria-label={`${verb} ${countdown(left)}`}>
      <Chip tone={tone} icon="clock">
        {verb} {countdown(left)}
      </Chip>
    </span>
  );
}

/** Primary submit button: looks disabled until every requirement is met, and shows the checklist on hover/focus. */
export function SubmitReviewButton({ onSubmit, className, full }: { onSubmit: () => void; className?: string; full?: boolean }) {
  const { req, readOnly } = useReview();
  const [open, setOpen] = useState(false);
  if (readOnly) return null;
  const blocked = !req.canSubmit;
  return (
    <span
      className={cn('relative inline-flex', full && 'w-full', className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <Button
        variant="primary"
        aria-disabled={blocked || undefined}
        aria-describedby={blocked ? 'submit-checklist' : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={onSubmit}
        className={cn(full && 'w-full justify-center', blocked && 'cursor-not-allowed opacity-50 hover:translate-y-0')}
      >
        <Icon name="send" size={16} /> Submit review
      </Button>
      {blocked ? (
        <span
          id="submit-checklist"
          role="tooltip"
          className={cn(
            'absolute right-0 top-full z-40 mt-2 w-72 rounded-xl bg-ink px-3.5 py-3 text-left text-xs text-white shadow-pop',
            open ? 'tooltip-in' : 'hidden',
          )}
        >
          <span className="mb-1.5 block font-semibold">Before you can submit</span>
          {req.checklist.map((c) => (
            <span key={c.id} className="flex items-start gap-1.5 py-0.5">
              <Icon name={c.met ? 'checkCircle' : 'clock'} size={13} className={cn('mt-px shrink-0', c.met ? 'text-emerald-300' : 'text-amber-300')} />
              <span className={c.met ? 'text-white/60 line-through' : ''}>{c.label}</span>
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
}

export interface ReviewHeaderActions {
  onQueue: () => void;
  onGuidelines: () => void;
  onScoreHelp: () => void;
  onSubmit: () => void;
}

export function ReviewHeader({ queueCount, actions }: { queueCount: number; actions: ReviewHeaderActions }) {
  const { state, profile } = useReview();
  const s = state.ms.session;
  const tz = profile.timezone;
  const live = state.ms.classState === 'live';

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-page/90 backdrop-blur supports-[backdrop-filter]:bg-page/75">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">Class review</p>
          <h1 className="flex min-w-0 items-center gap-2 font-serif text-lg font-semibold leading-tight sm:text-2xl">
            <span className="truncate">{s.teacher.name}</span>
            <Icon name="arrowRight" size={18} className="shrink-0 text-muted" />
            <span className="sr-only">teaching</span>
            <span className="truncate">{s.student.name}</span>
          </h1>
          <p className="mt-0.5 text-sm text-muted">
            {s.student.level} · {dayLabel(s.schedule.startAt, tz)} · {clockRange(s.schedule.startAt, s.schedule.durationMin, tz)}{' '}
            <span className="whitespace-nowrap">(your time)</span> · {s.schedule.durationMin} min
          </p>
        </div>

        <div className="flex items-center gap-1">
          <Button variant="secondary" size="sm" onClick={actions.onQueue} aria-label={`Queue, ${queueCount} to review`}>
            <Icon name="list" size={16} /> Queue <span className="tabular-nums">({queueCount})</span>
          </Button>
          <InfoTip id="queue" label="the queue" align="end" className="mr-1" />
          <Button variant="ghost" size="sm" onClick={actions.onGuidelines} aria-label="Guidelines">
            <Icon name="info" size={18} /> <span className="hidden lg:inline">Guidelines</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={actions.onScoreHelp} aria-label="How your score works">
            <Icon name="help" size={18} /> <span className="hidden xl:inline">How your score works</span>
          </Button>
          <ShortcutsPopover />
          <SubmitReviewButton onSubmit={actions.onSubmit} className="ml-1 hidden sm:inline-flex" />
        </div>

        <div className="flex w-full flex-wrap items-center gap-2" aria-label="Review status">
          {live ? (
            <Chip tone="danger" icon="radio">
              <span className="live-blink">Live now</span>
            </Chip>
          ) : null}
          {state.ms.reviewTypes.map((t) => (
            <Chip key={t} tone={t === 'red_flag' ? 'danger' : 'neutral'}>
              <span aria-hidden>{reviewTypeLabels[t].emoji}</span> {reviewTypeLabels[t].label}
            </Chip>
          ))}
          <InfoTip id="reviewTypes" label="the review type" />
          <ReviewDeadline />
          <InfoTip id="deadline" label="the review deadline" />
        </div>
      </div>
    </header>
  );
}
