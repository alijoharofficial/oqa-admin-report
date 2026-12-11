import { attendanceLabels } from '@/lib/report/labels';
import type { AttendanceStatus } from '@/lib/report/types';
import type { SubmittedReview } from '@/lib/monitor/types';
import { auditDecisions, auditResultFrom, emptyAuditInput } from './auditDecisions';
import type { Configs } from './scores';
import type { AdminClass, AdminFlagAction, AuditInput, ParentContacted, RedFlagCase, TrailEvent } from './types';

/**
 * Pure state changes behind every admin action. Each one writes to the
 * class's audit trail. The data layer (lib/data/adminApi.ts) calls these and
 * returns the updated item with the recalculated scores.
 */

const iso = (ms: number) => new Date(ms).toISOString();

function trail(cls: AdminClass, e: Omit<TrailEvent, 'role'> & { role?: TrailEvent['role'] }): AdminClass {
  return { ...cls, trail: [...cls.trail, { role: 'admin', ...e }] };
}

/* ---------- Reviews ---------- */

/** Moves the review to another monitor. The clock restarts for them; the original monitor's miss counts after 24 hrs. */
export function reassignReview(cls: AdminClass, to: string, now: number, by: string, names: (id: string) => string): AdminClass {
  if (cls.review.submitted) throw new Error('This class is already reviewed.');
  if (to === cls.review.monitorId) return cls;
  const next: AdminClass = {
    ...cls,
    review: {
      ...cls.review,
      monitorId: to,
      assignedAt: iso(now),
      reassignments: [...cls.review.reassignments, { from: cls.review.monitorId, to, at: iso(now), by }],
    },
  };
  return trail(next, { at: iso(now), who: by, field: 'Review', value: `Reassigned from ${names(cls.review.monitorId)} to ${names(to)}` });
}

/** "Review myself": admin submits the same review form the monitor uses. */
export function submitAdminReview(cls: AdminClass, submitted: SubmittedReview, by: string): AdminClass {
  const next: AdminClass = { ...cls, review: { ...cls.review, submitted, byAdmin: true } };
  return trail(next, { at: iso(submitted.submittedAt), who: by, field: 'Review', value: 'Reviewed by admin' });
}

/* ---------- Red flags ---------- */

export interface RedFlagActionInput {
  actions: AdminFlagAction[];
  parentContacted: ParentContacted | null;
  parentContactedAt: string | null;
  note: string;
  /** Overturn the monitor's decision. */
  overturnTo: 'confirmed' | 'rejected' | null;
  close: boolean;
}

export const adminFlagActionLabels: Record<AdminFlagAction, string> = {
  warning: 'Warning to teacher',
  call_parent: 'Call parent',
  suspend: 'Suspend teacher',
  remove_from_student: 'Remove teacher from student',
  no_action: 'No action (false alarm)',
};

export function redFlagActionErrors(input: RedFlagActionInput): string[] {
  const e: string[] = [];
  if (!input.note.trim()) e.push('Write an admin note');
  if (input.close && !input.actions.length) e.push('Pick at least one action before closing');
  if (input.parentContacted === 'yes' && !input.parentContactedAt) e.push('Add when the parent was contacted');
  if (input.actions.includes('no_action') && input.actions.length > 1) e.push('“No action” can’t be combined with other actions');
  return e;
}

/**
 * Applies the admin's action. Overturning a monitor's rejection to Confirmed
 * is recorded as an audit with a red-flag error: Accuracy becomes 1 and the
 * class score becomes 1 (through classScore).
 */
export function applyRedFlagAction(
  c: RedFlagCase,
  cls: AdminClass,
  input: RedFlagActionInput,
  now: number,
  by: string,
  cfg: Configs,
): { case: RedFlagCase; cls: AdminClass } {
  const errors = redFlagActionErrors(input);
  if (errors.length) throw new Error(errors[0]);
  const at = iso(now);
  let nextCls = cls;
  const nextCase: RedFlagCase = {
    ...c,
    actions: input.actions,
    parentContacted: input.parentContacted,
    parentContactedAt: input.parentContactedAt,
    adminNote: input.note,
    adminDecision: input.overturnTo ?? c.adminDecision,
    status: input.close ? 'closed' : input.actions.length ? 'action_taken' : 'open',
    updatedAt: at,
  };

  if (input.overturnTo && cls.review.submitted) {
    const draft = cls.review.submitted.draft;
    const key = `flag:${c.flagId}`;
    const item = auditDecisions(cls.ms, draft).find((d) => d.key === key);
    const prev = cls.audit?.input ?? emptyAuditInput();
    const monitorValue = item?.monitorValue;
    const want = input.overturnTo === 'confirmed' ? 'confirm' : 'reject';
    const auditInput: AuditInput = {
      ...prev,
      decisions: { ...prev.decisions, [key]: monitorValue === want ? { agree: true } : { agree: false, correct: want, reason: input.note } },
    };
    nextCls = { ...nextCls, audit: { input: auditInput, result: auditResultFrom(cls.ms, draft, auditInput, cfg.monitor), at, by } };
    nextCls = trail(nextCls, { at, who: by, field: 'Red flag decision', value: `Overturned to ${input.overturnTo}`, note: input.note });
  }
  nextCls = trail(nextCls, {
    at,
    who: by,
    field: 'Red flag action',
    value: [input.actions.map((a) => adminFlagActionLabels[a]).join(', ') || 'Note added', input.close ? 'closed' : ''].filter(Boolean).join(' · '),
    note: input.note,
  });
  if (input.parentContacted === 'yes')
    nextCls = trail(nextCls, { at, who: by, field: 'Parent contacted', value: input.parentContactedAt ?? at });
  return { case: nextCase, cls: nextCls };
}

/* ---------- Audit ---------- */

export function applyAudit(cls: AdminClass, input: AuditInput, now: number, by: string, cfg: Configs): AdminClass {
  const sub = cls.review.submitted;
  if (!sub) throw new Error('Nothing to audit: the class has no review yet.');
  const result = auditResultFrom(cls.ms, sub.draft, input, cfg.monitor);
  const at = iso(now);
  let next: AdminClass = { ...cls, audit: { input, result, at, by } };
  for (const d of auditDecisions(cls.ms, sub.draft)) {
    const a = input.decisions[d.key];
    if (a && !a.agree)
      next = trail(next, { at, who: by, field: d.label, value: `Overturned: ${d.options.find((o) => o.value === a.correct)?.label ?? a.correct}`, note: a.reason });
  }
  return trail(next, {
    at,
    who: by,
    field: 'Audit',
    value: result.redFlagError
      ? 'Red flag error found'
      : result.overturned || result.ratingsOff
        ? `${result.overturned} overturned · ${result.ratingsOff} rating${result.ratingsOff === 1 ? '' : 's'} off`
        : 'Agreed with the monitor',
    note: input.note || undefined,
  });
}

/* ---------- Overrides ---------- */

export function overrideAttendance(cls: AdminClass, value: AttendanceStatus, reason: string, now: number, by: string): AdminClass {
  if (!reason.trim()) throw new Error('A reason is required');
  const next: AdminClass = { ...cls, overrides: { ...cls.overrides, attendance: { value, reason, by, at: iso(now) } } };
  return trail(next, { at: iso(now), who: by, field: 'Attendance', value: `Overridden to ${attendanceLabels[value]}`, note: reason });
}

export function overridePaid(cls: AdminClass, value: boolean, reason: string, now: number, by: string): AdminClass {
  if (!reason.trim()) throw new Error('A reason is required');
  const next: AdminClass = { ...cls, overrides: { ...cls.overrides, paid: { value, reason, by, at: iso(now) } } };
  return trail(next, { at: iso(now), who: by, field: 'Paid', value: value ? 'Overridden to paid' : 'Overridden to not paid', note: reason });
}
