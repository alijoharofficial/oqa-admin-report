import type { ReviewScoreResult } from '@/lib/monitor';
import { auditResultFrom, correctDraft } from './auditDecisions';
import { classScore, reviewQuality, type ClassScore, type Configs } from './scores';
import type { AdminClass, AuditInput, AuditQueueItem, AuditReason, Monitor, RedFlagCase, Teacher } from './types';

/**
 * Live preview for the audit drawer: monitor Accuracy and review quality,
 * and the teacher's class score, before → after the audit. Both "after"
 * values come from the shared engines.
 */
export interface AuditImpact {
  before: { review: ReviewScoreResult; accuracy: number; classScore: ClassScore };
  after: { review: ReviewScoreResult; accuracy: number; classScore: ClassScore };
}

export function auditImpact(cls: AdminClass, input: AuditInput, cfg: Configs, cases: RedFlagCase[] = []): AuditImpact | null {
  const sub = cls.review.submitted;
  if (!sub) return null;
  // "Before" = the review as the monitor left it (pending audit counts as full Accuracy).
  const plain: AdminClass = { ...cls, audit: null };
  const otherCases = cases.filter((c) => c.classId !== cls.id || !c.adminDecision);
  const beforeReview = reviewQuality(plain, cfg, null)!;
  const beforeClass = classScore(plain, cfg, { cases: otherCases });

  const result = auditResultFrom(cls.ms, sub.draft, input, cfg.monitor);
  const corrected = correctDraft(cls.ms, sub.draft, input);
  const afterReview = reviewQuality(plain, cfg, result)!;
  const confirmed = cls.ms.redFlags.some((f) => corrected.redFlags[f.id]?.verdict === 'confirm') || input.missedRedFlag;
  const afterClass = classScore(plain, cfg, { correctedDraft: corrected, redFlagConfirmed: confirmed });
  const acc = (r: ReviewScoreResult) => r.components.find((c) => c.id === 'accuracy')!.score;
  return {
    before: { review: beforeReview, accuracy: acc(beforeReview), classScore: beforeClass },
    after: { review: afterReview, accuracy: acc(afterReview), classScore: afterClass },
  };
}

/* ---------- Audit sampling ---------- */

/** Deterministic 0–1 from a string, so the same review is always in or out of the sample. */
export function sampleRoll(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/**
 * Why a submitted review is audited, if at all: every confirmed red flag,
 * then a sample of the rest at the monitor's rate (10%, or 25% for monitors
 * overturned before, or the admin's own rate), raised for teachers on probation.
 */
export function auditReasons(cls: AdminClass, monitor: Monitor, teacher: Teacher, cfg: Configs): AuditReason[] {
  const sub = cls.review.submitted;
  if (!sub || cls.review.byAdmin) return [];
  const reasons: AuditReason[] = [];
  const a = cfg.monitor.audit;
  if (a.allConfirmedRedFlags && cls.ms.redFlags.some((f) => sub.draft.redFlags[f.id]?.verdict === 'confirm')) reasons.push('red_flag');
  const base = monitor.auditRate ?? (monitor.overturnedBefore ? a.overturnedBeforeRate : a.randomRate);
  const rate = Math.max(base, teacher.auditRate ?? 0);
  if (sampleRoll(cls.id) < rate) reasons.push(monitor.overturnedBefore && monitor.auditRate === null ? 'overturned_before' : teacher.auditRate && teacher.auditRate > base ? 'probation' : 'random');
  return reasons;
}

export const auditReasonLabels: Record<AuditReason, string> = {
  random: 'Random sample',
  overturned_before: 'Overturned before',
  red_flag: 'Confirmed red flag',
  admin_request: 'Admin request',
  probation: 'Teacher on probation',
};

export function auditQueueOrder(items: AuditQueueItem[]): AuditQueueItem[] {
  const rank = (i: AuditQueueItem) => (i.status === 'done' ? 3 : i.reasons.includes('red_flag') ? 0 : i.reasons.includes('overturned_before') ? 1 : 2);
  return [...items].sort((a, b) => rank(a) - rank(b) || a.sampledAt.localeCompare(b.sampledAt));
}
