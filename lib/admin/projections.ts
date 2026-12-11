import type { Session } from '@/lib/report/types';
import type { AuditResult, MonitorSession, ReviewDraft, TeacherReport } from '@/lib/monitor/types';
import type { AdminClass } from './types';

/**
 * What the teacher and monitor APIs may return for a class. Admin-only data
 * (red-flag cases and admin actions, the monitor's presence log, the audit
 * trail, admin's audit input, overrides' reasons) is stripped here, and the
 * tests check it never leaks.
 */

export interface TeacherClassView {
  session: Session;
  report: TeacherReport;
  /** Monitor feedback to the teacher, once reviewed. No admin note, no red flags. */
  feedback: string | null;
  ratings: ReviewDraft['ratings'] | null;
}

export function toTeacherView(cls: AdminClass): TeacherClassView {
  const d = cls.review.submitted?.draft;
  return {
    session: cls.ms.session,
    report: cls.ms.teacherReport,
    feedback: d ? d.feedback : null,
    ratings: d ? { ...d.ratings } : null,
  };
}

/**
 * The monitor sees the class, its red flags (to decide them) and only the
 * audit counts that feed their Accuracy. Their own presence log is kept for
 * admin and not sent back.
 */
export function toMonitorView(cls: AdminClass): MonitorSession {
  const { ms } = cls;
  const audit: AuditResult | null = cls.audit ? { ...cls.audit.result } : null;
  return {
    id: ms.id,
    session: ms.session,
    teacherReport: ms.teacherReport,
    classState: ms.classState,
    reviewTypes: ms.reviewTypes,
    redFlags: ms.redFlags,
    liveAlerts: ms.liveAlerts,
    history: ms.history,
    submitted: cls.review.submitted
      ? {
          draft: cls.review.submitted.draft,
          observation: { watched: [], liveJoinedAt: null, liveMinutes: 0, lastPlayedAt: null },
          submittedAt: cls.review.submitted.submittedAt,
        }
      : null,
    audit,
  };
}
