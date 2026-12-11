'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { ScoreRing } from '@/components/report/ScoreRing';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import type { ReactNode } from 'react';
import {
  monitorConfig,
  qualityWarningHints,
  qualityWarningLabels,
  reviewComponentLabels,
  type ReviewComponentId,
  type ReviewComponentResult,
} from '@/lib/monitor';
import { InfoTip } from './InfoTip';
import { useReview } from './ReviewContext';

const c = monitorConfig;
const pct = (id: ReviewComponentId) => `${Math.round(c.weights[id] * 100)}%`;
const line = (text: ReactNode) => <span className="block whitespace-normal">{text}</span>;
const hrs = (n: number) => `${n} hour${n === 1 ? '' : 's'}`;

/** What each part means, for the ⓘ popovers. Every number comes from monitorConfig. */
export const partHelp: Record<ReviewComponentId, ReactNode> = {
  timeliness: (() => {
    const b = c.timeliness.bands;
    return (
      <>
        {line(<span className="font-semibold">Timeliness {pct('timeliness')}</span>)}
        {line('How fast you submit the review after the class ends.')}
        {line(`• Within ${hrs(b[0].maxHours)} → full marks`)}
        {line(
          `• ${b[0].maxHours}–${b[1].maxHours} hours → ${b[1].score} · ${b[1].maxHours}–${b[2].maxHours} hours → ${b[2].score} · More than ${hrs(b[2].maxHours)} → ${c.timeliness.lateScore}`,
        )}
        {line(`• Red flag classes must be decided within ${hrs(c.timeliness.redFlagDecideWithinHours)}.`)}
      </>
    );
  })(),
  accuracy: (
    <>
      {line(<span className="font-semibold">Accuracy {pct('accuracy')}</span>)}
      {line('Were your marks and decisions correct?')}
      {line('Admin re-checks some reviews using the recording.')}
      {line('• Admin agrees → full marks')}
      {line(`• Each wrong decision or rating (${c.accuracy.ratingDiffThreshold}+ points off) → −${c.accuracy.overturnedPenalty}`)}
      {line(`• Missed or wrongly rejected a red flag → ${c.accuracy.redFlagErrorScore}`)}
      {line("Shows 'Pending audit' until admin checks.")}
    </>
  ),
  live: (() => {
    const b = c.live.bands;
    return (
      <>
        {line(<span className="font-semibold">Live response {pct('live')}</span>)}
        {line('How fast you join a class after a live alert (teacher late, long silence, red flag).')}
        {line(`• Within ${b[0].maxMinutes} minutes → full marks`)}
        {line(`• ${b[0].maxMinutes}–${b[1].maxMinutes} minutes → ${b[1].score} · Later or not joined → ${c.live.lateScore}`)}
        {line('• No alert, or you were already in the class → full marks.')}
      </>
    );
  })(),
};

const tone = (v: number) => (v >= monitorConfig.ring.green ? 'bg-success' : v >= monitorConfig.ring.amber ? 'bg-warn' : 'bg-danger');

export function ReviewBars({ components, withInfo = false }: { components: ReviewComponentResult[]; withInfo?: boolean }) {
  const reduce = useReducedMotion();
  return (
    <ul className="grid gap-1" aria-label="Review quality by part">
      {components.map((c, i) => (
        <li key={c.id} className="grid grid-cols-[8rem_minmax(0,1fr)_2rem] items-center gap-2">
          <span className="flex items-center gap-1 whitespace-nowrap text-[12px] text-ink">
            {reviewComponentLabels[c.id]} <span className="text-[10px] text-muted">{Math.round(c.weight * 100)}%</span>
            {withInfo ? (
              <Tooltip content={partHelp[c.id]} label={`What is ${reviewComponentLabels[c.id]}?`} side="bottom" align="center">
                <Icon name="info" size={12} className="text-muted transition hover:text-ink" />
              </Tooltip>
            ) : null}
          </span>
          <span className="block h-1 overflow-hidden rounded-full bg-soft">
            <motion.span
              className={cn('block h-full rounded-full', c.pending ? 'bg-locked' : tone(c.score))}
              initial={reduce ? false : { width: 0 }}
              animate={{ width: `${(c.score / 5) * 100}%` }}
              transition={{ duration: reduce ? 0 : 0.6, delay: reduce ? 0 : 0.1 + i * 0.05, ease: [0.22, 1, 0.36, 1] }}
            />
          </span>
          <span className={cn('text-right text-[12px] font-semibold tabular-nums', c.deductions.length ? 'text-ink' : 'text-success')}>
            {c.score.toFixed(1)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "Your review quality" mini card above the form. Click to open "How your score works". */
export function ReviewScoreCard({ onOpen }: { onOpen: () => void }) {
  const { reviewScore, warnings, readOnly, todos } = useReview();
  return (
    <section aria-labelledby="review-score-heading" className="rounded-card border border-line bg-card shadow-card">
      <div className="px-4 py-3.5 sm:px-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 id="review-score-heading" className="flex items-center gap-1.5 font-serif text-base font-semibold">
              Your review quality
              <InfoTip id="reviewQuality" label="Your review quality" />
            </h2>
            <p className="text-[11px] text-muted">How well you reviewed — not how the class went</p>
          </div>
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex shrink-0 items-center gap-0.5 rounded-full px-1 text-[12px] font-medium text-accent transition hover:bg-accent-soft"
          >
            How it works <Icon name="chevronRight" size={13} />
          </button>
        </div>
        <div className="mt-2 flex items-center gap-4">
          <ScoreRing
            value={reviewScore.total}
            size={76}
            thresholds={monitorConfig.ring}
            ariaLabel={`Your review quality ${reviewScore.total.toFixed(2)} out of 5${readOnly ? '' : ', provisional'}`}
          />
          <div className="min-w-0 flex-1">
            <ReviewBars components={reviewScore.components} withInfo />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-4 py-2.5 sm:px-5">
        {reviewScore.pendingAudit ? (
          <Chip size="sm" tone="locked" icon="hourglass">
            Accuracy: pending audit
          </Chip>
        ) : null}
        {reviewScore.pendingAudit ? <InfoTip id="pendingAudit" label="Pending audit" align="center" /> : null}
        <span className="text-[11px] text-muted">{readOnly ? 'As submitted.' : 'Provisional, if you submit now.'}</span>
        {warnings.map((w) =>
          w === 'same_ratings' ? (
            <span key={w} className="inline-flex items-center gap-1">
              <Chip size="sm" tone="warning" icon="alert">
                {qualityWarningLabels[w]}
              </Chip>
              <InfoTip id="sameRatings" label="Same ratings every time" />
            </span>
          ) : (
            <Tooltip key={w} content={`${qualityWarningHints[w]} Logged for admin; no score change here.`} label={qualityWarningLabels[w]}>
              <Chip size="sm" tone="warning" icon="alert">
                {qualityWarningLabels[w]}
              </Chip>
            </Tooltip>
          ),
        )}
      </div>
      {!readOnly && todos.length ? (
        <div className="border-t border-line px-4 py-3 sm:px-5">
          <p className="mb-1.5 flex items-center gap-1 text-[12px] font-semibold text-ink">
            Before you submit
            <InfoTip id="beforeYouSubmit" label="Before you submit" />
          </p>
          <ul className="grid gap-0.5" aria-label="Before you submit">
            {todos.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => document.getElementById(t.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="flex w-full items-start gap-2 rounded-md px-1 py-0.5 text-left text-[12px] text-ink transition hover:bg-soft"
                >
                  <span aria-hidden className="mt-0.5 h-3 w-3 shrink-0 rounded-[3px] border border-line-strong bg-card" />
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[11px] text-muted">These block Submit; they don&apos;t lower your score.</p>
        </div>
      ) : null}
    </section>
  );
}
