'use client';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/cn';
import {
  monitorSignalLabels,
  qualityWarningLabels,
  ratingIds,
  recommendationLabels,
  redFlagActionLabels,
  redFlagKindLabels,
  severityLabels,
  type QueueItem,
} from '@/lib/monitor';
import { attendanceLabels, componentHints, componentLabels, type ComponentId } from '@/lib/report';
import { clockRange, minuteLabel, signed } from '@/lib/report/time';
import { ReviewBars } from './ReviewScoreCard';
import { useReview } from './ReviewContext';

/** Confirm modal: decisions summary, teacher's score before → after, and the monitor's review score. */
export function SubmitReviewModal({ open, onClose, onConfirm }: { open: boolean; onClose: () => void; onConfirm: () => void }) {
  const { state, req, teacherScore, reviewedScore, reviewScore, warnings, averageRating } = useReviewSummary();
  const d = state.draft;
  const items = req.items;
  const lines: { text: string; tone: 'success' | 'danger' | 'neutral' }[] = [];
  for (const f of items.redFlags) {
    const x = d.redFlags[f.id];
    lines.push(
      x?.verdict === 'confirm'
        ? { text: `Red flag confirmed: ${redFlagKindLabels[f.kind]} · ${severityLabels[x.severity!]} · ${redFlagActionLabels[x.action!]}`, tone: 'danger' }
        : { text: `Red flag rejected: ${redFlagKindLabels[f.kind]}`, tone: 'neutral' },
    );
  }
  if (items.attendance) lines.push({ text: `Attendance change ${d.attendance.verdict === 'approve' ? 'approved' : 'rejected'}`, tone: d.attendance.verdict === 'approve' ? 'success' : 'danger' });
  for (const w of items.lessons) {
    const v = d.lessons[w]?.verdict;
    lines.push({ text: `${w === 'main' ? 'Main book' : 'Add-on'} lesson change ${v === 'approve' ? 'approved' : 'rejected'}`, tone: v === 'approve' ? 'success' : 'danger' });
  }
  for (const id of items.disputes) {
    const v = d.disputes[id]?.verdict;
    lines.push({ text: `Dispute on ${monitorSignalLabels[id].toLowerCase()} ${v === 'approve' ? 'accepted' : 'rejected'}`, tone: v === 'approve' ? 'success' : 'danger' });
  }
  for (const id of d.falseDetections) lines.push({ text: `False detection: ${monitorSignalLabels[id].toLowerCase()}`, tone: 'success' });
  if (req.showAttendanceCheck)
    lines.push(
      d.attendanceCheck.verdict === 'wrong'
        ? { text: `Attendance corrected to ${attendanceLabels[d.attendanceCheck.status!]}`, tone: 'danger' }
        : { text: `Attendance confirmed: ${attendanceLabels[req.baseAttendance]}`, tone: 'success' },
    );
  if (req.classHeld) {
    lines.push({ text: `Teaching rated ${averageRating?.toFixed(1)} on average`, tone: 'neutral' });
    const neg = Object.keys(d.negativeSigns).length;
    if (neg) lines.push({ text: `${neg} negative sign${neg > 1 ? 's' : ''} added`, tone: 'danger' });
    if (d.recommendation !== 'none') lines.push({ text: `Recommendation: ${recommendationLabels[d.recommendation]}`, tone: 'neutral' });
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="Submit your review?"
      description="The teacher sees your feedback and the final class score. Red-flag details stay with admin."
      footer={
        <>
          <Button onClick={onClose}>Keep reviewing</Button>
          <Button variant="primary" onClick={onConfirm} data-autofocus>
            <Icon name="send" size={16} /> Submit review
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">Your decisions</p>
          <ul className="grid gap-1 rounded-xl border border-line p-3 text-sm">
            {lines.map((l, i) => (
              <li key={i} className="flex items-start gap-2">
                <Icon
                  name={l.tone === 'success' ? 'checkCircle' : l.tone === 'danger' ? 'x' : 'info'}
                  size={15}
                  className={cn('mt-0.5 shrink-0', l.tone === 'success' ? 'text-success' : l.tone === 'danger' ? 'text-danger' : 'text-muted')}
                />
                {l.text}
              </li>
            ))}
          </ul>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-soft/70 p-3.5">
            <p className="text-xs text-muted">Teacher&apos;s class score</p>
            <p className="mt-1 font-serif text-2xl font-semibold tabular-nums">
              {teacherScore.total === null ? 'N/A' : teacherScore.total.toFixed(2)}
              <Icon name="arrowRight" size={16} className="mx-1.5 inline text-muted" />
              {reviewedScore.total === null ? 'N/A' : reviewedScore.total.toFixed(2)}
            </p>
          </div>
          <div className="rounded-xl bg-soft/70 p-3.5">
            <p className="text-xs text-muted">Your review quality</p>
            <p className="mt-1 font-serif text-2xl font-semibold tabular-nums">{reviewScore.total.toFixed(2)}</p>
            <p className="text-[11px] text-muted">Accuracy pending audit</p>
          </div>
        </div>
        <ReviewBars components={reviewScore.components} />
        <ul className="grid gap-1 text-xs">
          {req.checklist.map((c) => (
            <li key={c.id} className="flex items-center gap-1.5 text-success">
              <Icon name="checkCircle" size={13} /> {c.label}
            </li>
          ))}
        </ul>
        {warnings.length ? (
          <div className="flex flex-wrap gap-1.5">
            {warnings.map((w) => (
              <Chip key={w} tone="warning" size="sm" icon="alert">
                {qualityWarningLabels[w]}
              </Chip>
            ))}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

function useReviewSummary() {
  const v = useReview();
  const vals = ratingIds.map((id) => v.state.draft.ratings[id]).filter((x): x is number => !!x);
  return { ...v, averageRating: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null };
}

/** Line-by-line receipt of the teacher's class score after your decisions. */
export function ClassReceiptModal({ open, onClose, focus }: { open: boolean; onClose: () => void; focus?: ComponentId }) {
  const { reviewedScore } = useReview();
  return (
    <Modal open={open} onClose={onClose} size="md" title="Teacher's class score" description="With your decisions applied so far.">
      <div className="grid gap-3">
        {reviewedScore.components.map((comp) => (
          <div key={comp.id} className={cn('rounded-xl border p-4', focus === comp.id ? 'border-accent bg-accent-soft/40' : 'border-line')}>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-medium text-ink">{componentLabels[comp.id]}</p>
              <p className="text-xs text-muted">Counts for {Math.round(comp.weight * 100)}%</p>
            </div>
            <p className="text-xs text-muted">{componentHints[comp.id]}</p>
            <dl className="mt-3 grid gap-1.5 text-sm tabular-nums">
              {comp.deductions.length === 0 ? (
                <div className="flex justify-between gap-3 text-success">
                  <dt>No deductions</dt>
                  <dd>0</dd>
                </div>
              ) : (
                comp.deductions.map((d, i) => (
                  <div key={i} className="flex justify-between gap-3">
                    <dt className="min-w-0">
                      {d.label}
                      {d.at !== undefined ? <span className="text-muted"> · {minuteLabel(d.at)}</span> : null}
                      {d.disputed ? <Chip tone="warning" size="sm" className="ml-1.5">Disputed</Chip> : null}
                      {d.pending ? <Chip tone="warning" size="sm" className="ml-1.5">Waiting for you</Chip> : null}
                    </dt>
                    <dd className="shrink-0 font-medium text-danger">{signed(d.points)}</dd>
                  </div>
                ))
              )}
              <div className="mt-1 flex justify-between gap-3 border-t border-line pt-2 font-medium">
                <dt>
                  Score {comp.score.toFixed(2)} × {Math.round(comp.weight * 100)}%
                </dt>
                <dd>{comp.weighted.toFixed(2)}</dd>
              </div>
            </dl>
          </div>
        ))}
        <div className="rounded-xl bg-ink p-4 text-white">
          <p className="text-sm text-white/75">Class score</p>
          <p className="mt-1 text-sm tabular-nums">
            {reviewedScore.components.map((x) => x.weighted.toFixed(2)).join(' + ')} ={' '}
            <span className="font-serif text-2xl font-semibold">{reviewedScore.total?.toFixed(2) ?? 'N/A'}</span>
          </p>
        </div>
      </div>
    </Modal>
  );
}

/** Before switching classes with input that isn't submitted. */
export function SwitchWarningModal({ target, onStay, onSwitch }: { target: QueueItem | null; onStay: () => void; onSwitch: () => void }) {
  return (
    <Modal
      open={!!target}
      onClose={onStay}
      size="sm"
      title="Leave this review for now?"
      description="You haven't submitted it. Your draft is saved on this device, so you can come back to it from the queue."
      footer={
        <>
          <Button onClick={onStay} data-autofocus>
            Stay here
          </Button>
          <Button variant="primary" onClick={onSwitch}>
            Switch class <Icon name="arrowRight" size={16} />
          </Button>
        </>
      }
    >
      {target ? (
        <p className="rounded-xl bg-soft px-3.5 py-3 text-sm">
          Next: <span className="font-medium">{target.teacher} → {target.student}</span>
        </p>
      ) : null}
    </Modal>
  );
}

/** Shown after a successful submit: go to the next class in the queue (in place). */
export function NextClassModal({
  next,
  open,
  onClose,
  onGo,
  timezone,
}: {
  next: QueueItem | null;
  open: boolean;
  onClose: () => void;
  onGo: () => void;
  timezone: string;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Review sent"
      description={next ? 'Ready for the next class in your queue?' : 'Your queue is clear. Well done.'}
      footer={
        <>
          <Button onClick={onClose}>Stay on this review</Button>
          {next ? (
            <Button variant="primary" onClick={onGo} data-autofocus>
              Next class <Icon name="arrowRight" size={16} />
            </Button>
          ) : null}
        </>
      }
    >
      {next ? (
        <div className="rounded-xl border border-line px-3.5 py-3">
          <p className="text-sm font-semibold">
            {next.teacher} → {next.student}
          </p>
          <p className="text-xs text-muted">{clockRange(next.startAt, next.durationMin, timezone)}</p>
        </div>
      ) : (
        <p className="flex items-center gap-2 rounded-xl bg-success-soft px-3.5 py-3 text-sm text-success">
          <Icon name="checkCircle" size={16} /> Nothing left to review.
        </p>
      )}
    </Modal>
  );
}
