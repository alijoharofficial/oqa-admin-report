import { attendanceLabels, attendanceOptions } from '@/lib/report/labels';
import type { AttendanceStatus, SignalId } from '@/lib/report/types';
import { countRatingsOff, monitorSignalLabels, negativeSignLabels, ratingIds, redFlagKindLabels } from '@/lib/monitor';
import type { MonitorConfig } from '@/lib/monitor/config';
import type { AuditResult, MonitorSession, NegativeSign, RatingId, ReviewDraft } from '@/lib/monitor/types';
import type { AuditInput } from './types';

/**
 * The monitor decisions an admin audit can agree with or overturn, and what
 * overturning them does. Pure: no scores here (see audit.ts for the preview).
 */

export type AuditDecisionKind =
  | 'red_flag'
  | 'attendance'
  | 'lesson'
  | 'dispute'
  | 'false_detection'
  | 'negative_sign'
  | 'attendance_check';

export interface AuditDecision {
  key: string;
  kind: AuditDecisionKind;
  label: string;
  /** What the monitor decided, in words. */
  monitorLabel: string;
  monitorValue: string;
  /** Values admin can pick when overturning (never the monitor's own). */
  options: { value: string; label: string }[];
}

const verdictWords = {
  approve: 'Approved',
  reject: 'Rejected',
  confirm: 'Confirmed',
} as const;

export function auditDecisions(ms: MonitorSession, draft: ReviewDraft): AuditDecision[] {
  const out: AuditDecision[] = [];
  for (const f of ms.redFlags) {
    const v = draft.redFlags[f.id]?.verdict;
    if (!v) continue;
    out.push({
      key: `flag:${f.id}`,
      kind: 'red_flag',
      label: `Red flag: ${redFlagKindLabels[f.kind]}`,
      monitorValue: v,
      monitorLabel: v === 'confirm' ? 'Confirmed' : 'Rejected (false alarm)',
      options: v === 'confirm' ? [{ value: 'reject', label: 'Reject — false alarm' }] : [{ value: 'confirm', label: 'Confirm — it happened' }],
    });
  }
  const binary = (key: string, kind: AuditDecisionKind, label: string, v: 'approve' | 'reject', words: [string, string] = ['Approve', 'Reject']) =>
    out.push({
      key,
      kind,
      label,
      monitorValue: v,
      monitorLabel: verdictWords[v],
      options: [v === 'approve' ? { value: 'reject', label: words[1] } : { value: 'approve', label: words[0] }],
    });

  if (ms.teacherReport.edits.attendance && draft.attendance.verdict)
    binary('attendance', 'attendance', `Attendance change to “${attendanceLabels[ms.teacherReport.edits.attendance.value]}”`, draft.attendance.verdict);
  for (const w of ['main', 'addon'] as const) {
    const v = draft.lessons[w]?.verdict;
    if (v) binary(`lesson:${w}`, 'lesson', `${w === 'main' ? 'Main book' : 'Add-on book'} lesson change`, v);
  }
  for (const [id, d] of Object.entries(draft.disputes) as [SignalId, ReviewDraft['disputes'][SignalId]][]) {
    if (d?.verdict) binary(`dispute:${id}`, 'dispute', `Dispute: ${monitorSignalLabels[id].toLowerCase()}`, d.verdict, ['Accept dispute', 'Reject dispute']);
  }
  for (const id of draft.falseDetections)
    out.push({
      key: `false:${id}`,
      kind: 'false_detection',
      label: `“System got this wrong”: ${monitorSignalLabels[id].toLowerCase()}`,
      monitorValue: 'yes',
      monitorLabel: 'Marked as a false detection',
      options: [{ value: 'no', label: 'Detection was right' }],
    });
  for (const k of Object.keys(draft.negativeSigns) as NegativeSign[])
    out.push({
      key: `neg:${k}`,
      kind: 'negative_sign',
      label: `Negative sign: ${negativeSignLabels[k].toLowerCase()}`,
      monitorValue: 'yes',
      monitorLabel: 'Added',
      options: [{ value: 'no', label: "Didn't happen — remove" }],
    });
  const check = draft.attendanceCheck;
  if (check.verdict) {
    const value = check.verdict === 'wrong' && check.status ? check.status : 'correct';
    out.push({
      key: 'check',
      kind: 'attendance_check',
      label: 'Attendance check',
      monitorValue: value,
      monitorLabel: value === 'correct' ? 'System status is correct' : `Corrected to “${attendanceLabels[value as AttendanceStatus]}”`,
      options: [
        { value: 'correct', label: 'System status is correct' },
        ...attendanceOptions.map((s) => ({ value: s, label: attendanceLabels[s] })),
      ].filter((o) => o.value !== value),
    });
  }
  return out;
}

/** The monitor's draft with every overturned decision corrected and admin's ratings in place of the monitor's. */
export function correctDraft(ms: MonitorSession, draft: ReviewDraft, input: AuditInput): ReviewDraft {
  const d: ReviewDraft = structuredClone(draft);
  for (const item of auditDecisions(ms, draft)) {
    const a = input.decisions[item.key];
    if (!a || a.agree) continue;
    const correct = a.correct ?? item.options[0]?.value;
    if (!correct) continue;
    const [, id] = item.key.split(':') as [string, string];
    switch (item.kind) {
      case 'red_flag':
        d.redFlags[id] = { ...d.redFlags[id], verdict: correct as 'confirm' | 'reject' };
        break;
      case 'attendance':
        d.attendance = { verdict: correct as 'approve' | 'reject' };
        break;
      case 'lesson':
        d.lessons[id as 'main' | 'addon'] = { verdict: correct as 'approve' | 'reject' };
        break;
      case 'dispute':
        d.disputes[id as SignalId] = { verdict: correct as 'approve' | 'reject' };
        break;
      case 'false_detection':
        d.falseDetections = d.falseDetections.filter((x) => x !== id);
        break;
      case 'negative_sign':
        delete d.negativeSigns[id as NegativeSign];
        break;
      case 'attendance_check':
        d.attendanceCheck = correct === 'correct' ? { verdict: 'correct' } : { verdict: 'wrong', status: correct as AttendanceStatus };
        break;
    }
  }
  for (const r of ratingIds) if (typeof input.ratings[r] === 'number') d.ratings[r] = input.ratings[r];
  return d;
}

/** Ratings where admin and monitor are 2+ points apart (threshold from monitorConfig). */
export function ratingsOffIds(draft: ReviewDraft, adminRatings: Partial<Record<RatingId, number>>, cfg: MonitorConfig): RatingId[] {
  return ratingIds.filter((r) => {
    const a = adminRatings[r];
    const m = draft.ratings[r];
    return typeof a === 'number' && typeof m === 'number' && Math.abs(a - m) >= cfg.accuracy.ratingDiffThreshold;
  });
}

/**
 * Counts for the monitor's Accuracy (read by calculateMonitorReviewScore):
 *  - each overturned decision (a confirmed red flag rejected by admin counts here too)
 *  - each rating 2+ points from admin's
 *  - a red flag the monitor rejected that admin confirms, or one they missed → Accuracy 1
 */
export function auditResultFrom(ms: MonitorSession, draft: ReviewDraft, input: AuditInput, cfg: MonitorConfig): AuditResult {
  let overturned = 0;
  let redFlagError = input.missedRedFlag;
  for (const item of auditDecisions(ms, draft)) {
    const a = input.decisions[item.key];
    if (!a || a.agree) continue;
    if (item.kind === 'red_flag' && item.monitorValue === 'reject') redFlagError = true;
    else overturned++;
  }
  return { overturned, ratingsOff: countRatingsOff(draft.ratings, input.ratings, cfg), redFlagError };
}

/** What still blocks Submit audit. */
export function auditInputErrors(ms: MonitorSession, draft: ReviewDraft, input: AuditInput): string[] {
  const errors: string[] = [];
  for (const item of auditDecisions(ms, draft)) {
    const a = input.decisions[item.key];
    if (!a) errors.push(`Agree or overturn: ${item.label}`);
    else if (!a.agree && (!a.correct || !a.reason?.trim())) errors.push(`Pick the correct decision and a reason: ${item.label}`);
  }
  const rated = ratingIds.filter((r) => typeof draft.ratings[r] === 'number');
  if (rated.some((r) => typeof input.ratings[r] !== 'number')) errors.push('Give your own rating for each line');
  return errors;
}

export function emptyAuditInput(): AuditInput {
  return { decisions: {}, ratings: {}, missedRedFlag: false, note: '' };
}
