import type { ScoringConfig } from '@/lib/report/config';
import { round2 } from '@/lib/report/derive';
import type { ScoreResult } from '@/lib/report/types';
import {
  calculateMonitorReviewScore,
  calculateReviewedScore,
  reviewScoreInput,
  teacherProvisionalScore,
  type ReviewScoreResult,
} from '@/lib/monitor';
import type { MonitorConfig } from '@/lib/monitor/config';
import type { AuditResult, ReviewDraft, TeacherReport } from '@/lib/monitor/types';
import { correctDraft } from './auditDecisions';
import type { AdminClass, MonitorFlagDecision, RedFlagCase } from './types';

/**
 * Final values for one class, from the shared engines. The admin page never
 * works these out itself: the data layer calls these and returns the results
 * with every action.
 */

const MIN = 60_000;
const HOUR = 3_600_000;

export interface Configs {
  scoring: ScoringConfig;
  monitor: MonitorConfig;
}

export function classEndMs(cls: AdminClass): number {
  const s = cls.ms.session.schedule;
  return new Date(s.startAt).getTime() + s.durationMin * MIN;
}

/** The monitor's verdict on one flag, from their submitted review. */
export function monitorFlagDecision(cls: AdminClass, flagId: string): MonitorFlagDecision {
  const v = cls.review.submitted?.draft.redFlags[flagId]?.verdict;
  return v === 'confirm' ? 'confirmed' : v === 'reject' ? 'rejected' : 'pending';
}

/** Admin's overturn wins over the monitor's decision. */
export function effectiveFlagDecision(cls: AdminClass, c: Pick<RedFlagCase, 'flagId' | 'adminDecision'> | undefined, flagId: string): MonitorFlagDecision {
  if (c?.adminDecision) return c.adminDecision;
  return monitorFlagDecision(cls, flagId);
}

/** Teacher report and monitor draft with admin overrides and the audit applied. */
export function effectiveInputs(cls: AdminClass, correctedDraft?: ReviewDraft): { report: TeacherReport; draft: ReviewDraft | null } {
  let report = cls.ms.teacherReport;
  let draft = correctedDraft ?? cls.review.submitted?.draft ?? null;
  const att = cls.overrides.attendance;
  if (att) {
    report = { ...report, edits: { ...report.edits, attendance: { value: att.value } } };
    // Admin's override is final: count it as approved, and drop the monitor's own correction.
    if (draft) draft = { ...draft, attendance: { verdict: 'approve' }, attendanceCheck: {} };
  }
  return { report, draft };
}

export interface ClassScore {
  result: ScoreResult;
  /** Score after any confirmed red flag. */
  total: number | null;
  redFlagConfirmed: boolean;
  /** No final review yet, or something still pending. */
  provisional: boolean;
  paid: boolean;
}

/**
 * The teacher's class score: the monitor-reviewed score through the shared
 * engine (or the teacher's provisional score before the review), with admin
 * overrides and the audit applied. A confirmed red flag makes it
 * `monitorConfig.redFlagConfirmedClassScore`.
 */
export function classScore(
  cls: AdminClass,
  cfg: Configs,
  opts: { cases?: RedFlagCase[]; correctedDraft?: ReviewDraft; redFlagConfirmed?: boolean } = {},
): ClassScore {
  const { report, draft } = effectiveInputs(cls, opts.correctedDraft ?? auditedDraft(cls));
  const result = draft
    ? calculateReviewedScore(cls.ms.session, report, draft, cfg.scoring)
    : teacherProvisionalScore(cls.ms.session, report, cfg.scoring);
  const redFlagConfirmed =
    opts.redFlagConfirmed ??
    cls.ms.redFlags.some((f) => effectiveFlagDecision(cls, opts.cases?.find((c) => c.classId === cls.id && c.flagId === f.id), f.id) === 'confirmed');
  const total = result.total === null ? null : redFlagConfirmed ? cfg.monitor.redFlagConfirmedClassScore : result.total;
  const paid = cls.overrides.paid ? cls.overrides.paid.value : result.paid;
  return { result, total, redFlagConfirmed, provisional: !draft || result.provisional, paid };
}

/** The monitor's draft corrected by a done audit, if any. */
export function auditedDraft(cls: AdminClass): ReviewDraft | undefined {
  const sub = cls.review.submitted;
  return cls.audit && sub ? correctDraft(cls.ms, sub.draft, cls.audit.input) : undefined;
}

/* ---------- Monitor review quality ---------- */

/** Review quality of the submitted review (null when not submitted). */
export function reviewQuality(cls: AdminClass, cfg: Configs, audit: AuditResult | null = cls.audit?.result ?? null): ReviewScoreResult | null {
  const sub = cls.review.submitted;
  if (!sub) return null;
  return calculateMonitorReviewScore(
    reviewScoreInput({ ...cls.ms, audit }, sub.draft, sub.observation, sub.submittedAt),
    { classEndAt: classEndMs(cls) },
    cfg.monitor,
  );
}

/* ---------- Review deadlines ---------- */

export type ReviewBucket = 'done' | 'on_time' | 'overdue' | 'escalated' | 'missed';

/** Hours the current monitor has had it: from class end, or from the last reassignment. */
export function reviewHoursOpen(cls: AdminClass, now: number): number {
  const start = Math.max(classEndMs(cls), new Date(cls.review.assignedAt).getTime());
  return (now - start) / HOUR;
}

/** Overdue after 4 hrs · escalated after 12 hrs · missed after 24 hrs (all from monitorConfig). */
export function reviewBucket(cls: AdminClass, now: number, cfg: Configs): ReviewBucket {
  if (cls.review.submitted) return 'done';
  const h = reviewHoursOpen(cls, now);
  const m = cfg.monitor;
  if (h > m.missedReviewHours) return 'missed';
  if (h > m.escalateAfterHours) return 'escalated';
  if (h > m.timeliness.reviewWithinHours) return 'overdue';
  return 'on_time';
}

/**
 * Monitors whose review of this class counts as missed (score 1): anyone it
 * was taken from, once 24 hrs have passed since class end, and the current
 * monitor if they still haven't reviewed it 24 hrs after they got it.
 */
export function missedBy(cls: AdminClass, now: number, cfg: Configs): string[] {
  const out: string[] = [];
  const sinceEnd = (now - classEndMs(cls)) / HOUR;
  for (const r of cls.review.reassignments) if (sinceEnd > cfg.monitor.missedReviewHours && !out.includes(r.from)) out.push(r.from);
  if (reviewBucket(cls, now, cfg) === 'missed' && !out.includes(cls.review.monitorId)) out.push(cls.review.monitorId);
  return out;
}

/** Each review a monitor is accountable for: submitted reviews by quality, missed ones as 1. */
export function monitorReviewScores(classes: AdminClass[], monitorId: string, now: number, cfg: Configs): { classId: string; score: number; missed: boolean }[] {
  const out: { classId: string; score: number; missed: boolean }[] = [];
  for (const cls of classes) {
    if (cls.review.submitted && cls.review.monitorId === monitorId && !cls.review.byAdmin) {
      out.push({ classId: cls.id, score: reviewQuality(cls, cfg)!.total, missed: false });
    }
    if (missedBy(cls, now, cfg).includes(monitorId)) out.push({ classId: cls.id, score: cfg.monitor.missedReviewScore, missed: true });
  }
  return out;
}

export function average(xs: number[]): number | null {
  return xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}
