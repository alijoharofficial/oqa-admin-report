import type { AttendanceStatus, ConcernCategory } from '@/lib/report/types';
import type {
  AuditResult,
  MonitorSession,
  PastReview,
  RatingId,
  RedFlagKind,
  Severity,
  SubmittedReview,
} from '@/lib/monitor/types';

/**
 * Admin-side types. A class reuses the monitor's `MonitorSession` (which itself
 * reuses the teacher's `Session`). Everything here is admin-only: red-flag
 * cases, audits, the presence log and the audit trail never reach the teacher
 * or monitor APIs (see `lib/admin/projections.ts`).
 */

export interface AdminNote {
  text: string;
  by: string;
  at: string;
}

export interface Teacher {
  id: string;
  name: string;
  timezone: string;
  /** Leave days this month. */
  leaveDays: number;
  students: string[];
  probation: boolean;
  coaching: boolean;
  /** Extra audit rate set by admin (0–1), on top of the monitor's rate. */
  auditRate: number | null;
  notes: AdminNote[];
}

export interface Monitor {
  id: string;
  name: string;
  timezone: string;
  leaveDays: number;
  /** Admin overturned at least one of this monitor's decisions before (raises the audit rate). */
  overturnedBefore: boolean;
  /** Audit rate set by admin (0–1); null = from monitorConfig.audit. */
  auditRate: number | null;
  /** Most recent first, for the quality warnings. */
  recentReviews: PastReview[];
  notes: AdminNote[];
}

export interface Student {
  id: string;
  name: string;
  level: string;
  parent: string;
}

/** Who did what to a class, in order. The audit trail. */
export type TrailRole = 'system' | 'teacher' | 'monitor' | 'admin';

export interface TrailEvent {
  at: string;
  role: TrailRole;
  who: string;
  /** What changed, e.g. "Attendance", "Main book lesson", "Dispute: noise". */
  field: string;
  value: string;
  note?: string;
}

export interface Reassignment {
  from: string;
  to: string;
  at: string;
  by: string;
}

export interface ClassReview {
  monitorId: string;
  /** ISO the current monitor got it (class end, or the last reassignment). */
  assignedAt: string;
  submitted: SubmittedReview | null;
  reassignments: Reassignment[];
  /** Reviewed by admin through "Review myself". */
  byAdmin: boolean;
}

export interface Override<T> {
  value: T;
  reason: string;
  by: string;
  at: string;
}

/** Admin's agree/overturn on one monitor decision. */
export interface AuditItemInput {
  agree: boolean;
  /** The correct value when overturned (an option value from `AuditDecision.options`). */
  correct?: string;
  reason?: string;
}

export interface AuditInput {
  decisions: Record<string, AuditItemInput>;
  /** Admin's own 1–5 ratings. */
  ratings: Partial<Record<RatingId, number>>;
  /** Admin found a red flag the monitor (and the system) missed. */
  missedRedFlag: boolean;
  note: string;
}

export interface AdminAudit {
  input: AuditInput;
  result: AuditResult;
  at: string;
  by: string;
}

export interface AdminClass {
  id: string;
  teacherId: string;
  studentId: string;
  /** Session facts, teacher report, red flags, live alerts. */
  ms: MonitorSession;
  review: ClassReview;
  /** Admin's audit of the monitor's review, once done. */
  audit: AdminAudit | null;
  overrides: { attendance?: Override<AttendanceStatus>; paid?: Override<boolean> };
  /** Config versions this class was scored with. Past reports keep theirs. */
  configVersion: number;
  trail: TrailEvent[];
}

/* ---------- Red flags ---------- */

export type MonitorFlagDecision = 'pending' | 'confirmed' | 'rejected';
export type AdminFlagStatus = 'open' | 'action_taken' | 'closed';
export type AdminFlagAction = 'warning' | 'call_parent' | 'suspend' | 'remove_from_student' | 'no_action';
export type ParentContacted = 'yes' | 'no' | 'not_needed';

export interface RedFlagCase {
  id: string;
  classId: string;
  flagId: string;
  kind: RedFlagKind;
  detectedAt: string;
  /** System severity estimate, used until the monitor sets one. */
  systemSeverity: Severity;
  status: AdminFlagStatus;
  /** Admin overturned the monitor ("rejected" → confirmed, or confirmed → rejected). */
  adminDecision: 'confirmed' | 'rejected' | null;
  actions: AdminFlagAction[];
  parentContacted: ParentContacted | null;
  parentContactedAt: string | null;
  adminNote: string;
  updatedAt: string | null;
}

/* ---------- Audits ---------- */

export type AuditReason = 'random' | 'overturned_before' | 'red_flag' | 'admin_request' | 'probation';

export interface AuditQueueItem {
  /** Review id, "rv-<classId>". */
  id: string;
  classId: string;
  monitorId: string;
  reasons: AuditReason[];
  status: 'pending' | 'done';
  sampledAt: string;
}

/* ---------- Concerns and complaints ---------- */

export type IssueStatus = 'open' | 'in_progress' | 'resolved';

export interface Issue {
  id: string;
  kind: 'teacher_concern' | 'parent_complaint';
  classId: string;
  /** Teacher or parent name. */
  from: string;
  category: ConcernCategory | 'teaching_quality' | 'billing' | 'schedule';
  text: string;
  urgent: boolean;
  status: IssueStatus;
  createdAt: string;
  response: string;
  parentContactLog: string[];
  updatedAt: string | null;
}

/* ---------- Month-end ---------- */

export interface Adjustment {
  personId: string;
  /** PKR added to the deduction (negative = refund). */
  amountPkr: number;
  reason: string;
  by: string;
  at: string;
}

export interface MonthState {
  month: string; // YYYY-MM
  signedOff: { at: string; by: string } | null;
  adjustments: Adjustment[];
}

/* ---------- Stream ---------- */

export type StreamEvent =
  | { type: 'red_flag'; caseId: string }
  | { type: 'escalation'; classId: string }
  | { type: 'urgent_concern'; issueId: string };
