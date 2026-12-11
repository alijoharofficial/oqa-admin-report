import { scoringConfig, type ScoringConfig } from '@/lib/report/config';
import { round2 } from '@/lib/report/derive';
import { addonTaught, resolveBook } from '@/lib/report/edits';
import { buildComponent, calculateScore } from '@/lib/report/score';
import type { ComponentResult, Deduction, Disputes, Edits, ScoreResult, Session, SignalId } from '@/lib/report/types';
import { monitorConfig } from './config';
import { negativeSignLabels, ratingIds } from './labels';
import type { NegativeSign, ReviewDraft, TeacherReport } from './types';

/** The teacher's provisional score, exactly as their report page showed it. */
export function teacherProvisionalScore(session: Session, report: TeacherReport, config: ScoringConfig = scoringConfig): ScoreResult {
  return calculateScore(session, report.edits, report.disputes, config, report.status === 'auto_submitted' ? 'auto_submitted' : 'submitted');
}

/** Edits after the monitor's decisions: rejected changes fall back to the system value. */
export function effectiveEdits(session: Session, report: TeacherReport, draft: ReviewDraft): Edits {
  const edits: Edits = { ...report.edits };
  if (draft.attendance.verdict === 'reject') delete edits.attendance;
  for (const which of ['main', 'addon'] as const) {
    const e = edits[which];
    if (e && draft.lessons[which]?.verdict === 'reject') {
      const { unit, from, to, unitReason, rangeReason, ...rest } = e;
      void unit, void from, void to, void unitReason, void rangeReason;
      edits[which] = rest;
    }
  }
  const check = draft.attendanceCheck;
  if (check.verdict === 'wrong' && check.status) edits.attendance = { value: check.status };
  void session;
  return edits;
}

export function averageRating(draft: ReviewDraft): number | null {
  const vals = ratingIds.map((id) => draft.ratings[id]).filter((v): v is number => typeof v === 'number');
  return vals.length ? round2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
}

/**
 * The teacher's class score with the monitor's decisions applied. Undecided
 * items keep the teacher page's provisional treatment.
 *  - accepted disputes and "System got this wrong" remove that deduction
 *  - rejected disputes keep it (no longer marked disputed)
 *  - approved lesson changes clear the provisional curriculum score; rejected ones use the system value
 *  - each negative sign: −1 Conduct
 *  - optional Teaching quality component from the 5 ratings
 */
export function calculateReviewedScore(
  session: Session,
  report: TeacherReport,
  draft: ReviewDraft,
  config: ScoringConfig = scoringConfig,
): ScoreResult {
  const edits = effectiveEdits(session, report, draft);
  const pendingDisputes: Disputes = {};
  for (const [id, d] of Object.entries(report.disputes) as [SignalId, Disputes[SignalId]][]) {
    if (d && !draft.disputes[id]?.verdict) pendingDisputes[id] = d;
  }
  const status = report.status === 'auto_submitted' ? 'auto_submitted' : 'submitted';
  const base = calculateScore(session, edits, pendingDisputes, config, status);
  if (base.mode !== 'held' && base.mode !== 'no_class') return base;

  const removed = new Set<SignalId>(draft.falseDetections);
  for (const [id, d] of Object.entries(draft.disputes) as [SignalId, ReviewDraft['disputes'][SignalId]][]) {
    if (d?.verdict === 'approve' && report.disputes[id]) removed.add(id);
  }

  const held = base.mode === 'held';
  const withQuality = held && config.includeMonitorQualityInClassScore;
  const weights: Record<string, number> = held
    ? withQuality
      ? config.weights.heldWithQuality
      : config.weights.held
    : config.weights.noClass;

  const components: ComponentResult[] = [];
  for (const c of base.components) {
    let deductions: Deduction[] = c.deductions.filter((d) => !(d.signal && removed.has(d.signal)));
    if (c.id === 'curriculum') deductions = curriculumAfterReview(session, edits, report, draft, deductions, config);
    if (c.id === 'conduct') {
      for (const [tag, entry] of Object.entries(draft.negativeSigns) as [NegativeSign, ReviewDraft['negativeSigns'][NegativeSign]][]) {
        if (!entry) continue;
        deductions = [
          ...deductions,
          { label: `Monitor saw: ${negativeSignLabels[tag].toLowerCase()}`, points: -monitorConfig.negativeSignConductPenalty, at: entry.at ?? undefined },
        ];
      }
    }
    components.push(buildComponent(c.id, weights[c.id] ?? c.weight, deductions, config));
    if (withQuality && c.id === 'conduct') {
      const avg = averageRating(draft);
      const q: Deduction[] =
        avg === null
          ? [{ label: 'Waiting for the monitor’s ratings', points: 0, pending: true }]
          : avg < config.componentMax
            ? [{ label: `Monitor's average rating ${avg.toFixed(2)}`, points: round2(avg - config.componentMax) }]
            : [];
      components.push(buildComponent('quality', weights.quality!, q, config));
    }
  }

  const total = round2(components.reduce((s, c) => s + c.score * c.weight, 0));
  const pending = components.some((c) => c.deductions.some((d) => d.pending || d.disputed));
  const attendancePending = !!report.edits.attendance && !draft.attendance.verdict;
  return { ...base, components, total, provisional: pending || attendancePending };
}

function curriculumAfterReview(
  session: Session,
  edits: Edits,
  report: TeacherReport,
  draft: ReviewDraft,
  deductions: Deduction[],
  config: ScoringConfig,
): Deduction[] {
  const rest = deductions.filter((d) => !d.pending);
  const books = [
    { which: 'main' as const, label: 'Main book', r: resolveBook(session.mainBook, edits.main, config), taught: true },
    {
      which: 'addon' as const,
      label: 'Add-on book',
      r: resolveBook(session.addonBook, edits.addon, config),
      taught: addonTaught(session.addonBook, edits),
    },
  ];
  for (const b of books) {
    if (!b.taught) continue;
    const decision = draft.lessons[b.which]?.verdict;
    const teacherChanged = !!report.edits[b.which] && (b.r.unitEdited || b.r.rangeEdited || decision === 'reject');
    if (b.r.review === 'needs_review') {
      if (decision === 'approve') continue;
      return [
        { label: `${b.label} doesn't match the book record yet (until you decide)`, points: config.curriculum.mismatchProvisionalScore - config.componentMax, pending: true },
        ...rest,
      ];
    }
    if (b.r.review === 'mismatch') {
      return [
        {
          label: teacherChanged
            ? `${b.label} change rejected: the system value doesn't match the book record`
            : `${b.label} doesn't match the book record`,
          points: config.curriculum.mismatchProvisionalScore - config.componentMax,
        },
        ...rest,
      ];
    }
  }
  return rest;
}
