import { scoringConfig, type ScoringConfig } from './config';
import type {
  AddonBookRecord,
  AttendanceStatus,
  BookEdit,
  BookPosition,
  BookRecord,
  Disputes,
  Edits,
  Session,
} from './types';

/** Statuses where no lesson took place, so there is no lesson to record. */
export const noLessonStatuses: ReadonlySet<AttendanceStatus> = new Set([
  'student_noshow',
  'student_declined',
  'rescheduled',
  'teacher_absent',
]);

export function resolveAttendance(session: Session, edits: Edits): AttendanceStatus {
  return edits.attendance?.value ?? session.autoAttendance;
}

export function attendanceEdited(session: Session, edits: Edits): boolean {
  return !!edits.attendance && edits.attendance.value !== session.autoAttendance;
}

/**
 * auto_accepted: edited and matches the book record.
 * needs_review: edited and does not match (or there is no record).
 * mismatch: the system value itself does not match the book record.
 */
export type BookReview = 'auto_accepted' | 'needs_review' | 'mismatch' | null;

export interface ResolvedBook {
  position: BookPosition;
  unitEdited: boolean;
  rangeEdited: boolean;
  stoppedEdited: boolean;
  matchesLog: boolean | null;
  review: BookReview;
  needsUnitReason: boolean;
  needsRangeReason: boolean;
}

export function resolveBook(
  book: BookRecord,
  edit: BookEdit | undefined,
  config: ScoringConfig = scoringConfig,
): ResolvedBook {
  const sys = book.system;
  const position: BookPosition = {
    unit: edit?.unit ?? sys.unit,
    from: edit?.from ?? sys.from,
    to: edit?.to ?? sys.to,
    stoppedAt: edit?.stoppedAt ?? sys.stoppedAt,
  };
  const unitEdited = position.unit !== sys.unit;
  const rangeEdited = position.from !== sys.from || position.to !== sys.to;
  const stoppedEdited = position.stoppedAt !== sys.stoppedAt;
  const tol = config.curriculum.logMatchTolerance;
  const matchesLog = book.log
    ? position.unit === book.log.unit &&
      Math.abs(position.from - book.log.from) <= tol &&
      Math.abs(position.to - book.log.to) <= tol
    : null;
  const edited = unitEdited || rangeEdited;
  let review: BookReview = null;
  if (edited) review = matchesLog ? 'auto_accepted' : 'needs_review';
  else if (matchesLog === false) review = 'mismatch';

  const threshold = config.curriculum.rangeReasonThreshold;
  const needsRangeReason =
    Math.abs(position.from - sys.from) > threshold || Math.abs(position.to - sys.to) > threshold;

  return {
    position,
    unitEdited,
    rangeEdited,
    stoppedEdited,
    matchesLog,
    review,
    needsUnitReason: unitEdited,
    needsRangeReason,
  };
}

export function addonTaught(addon: AddonBookRecord, edits: Edits): boolean {
  return edits.addon?.taught ?? addon.taughtSystem;
}

export type FieldId =
  | 'attendance'
  | 'main-unit'
  | 'main-range'
  | 'addon-unit'
  | 'addon-range';

export interface MissingReason {
  field: FieldId;
  message: string;
}

export const otherTextMax = 120;

/** Reasons the teacher still has to give before submitting (brief section 4.2). */
export function validateEdits(
  session: Session,
  edits: Edits,
  config: ScoringConfig = scoringConfig,
): MissingReason[] {
  const out: MissingReason[] = [];
  const att = edits.attendance;
  if (att && attendanceEdited(session, edits)) {
    if (!att.reason) out.push({ field: 'attendance', message: 'Pick a reason for changing the attendance' });
    else if (att.reason === 'other' && !att.otherText?.trim())
      out.push({ field: 'attendance', message: 'Write a short reason for changing the attendance' });
    else if ((att.otherText?.length ?? 0) > otherTextMax)
      out.push({ field: 'attendance', message: `Keep the reason under ${otherTextMax} characters` });
  }
  if (noLessonStatuses.has(resolveAttendance(session, edits))) return out;

  const main = resolveBook(session.mainBook, edits.main, config);
  if (main.needsUnitReason && !edits.main?.unitReason)
    out.push({ field: 'main-unit', message: 'Pick a reason for changing the main book lesson' });
  if (main.needsRangeReason && !edits.main?.rangeReason)
    out.push({ field: 'main-range', message: 'Pick a reason for the big change in the main book range' });

  if (addonTaught(session.addonBook, edits)) {
    const addon = resolveBook(session.addonBook, edits.addon, config);
    if (addon.needsUnitReason && !edits.addon?.unitReason)
      out.push({ field: 'addon-unit', message: 'Pick a reason for changing the add-on lesson' });
    if (addon.needsRangeReason && !edits.addon?.rangeReason)
      out.push({ field: 'addon-range', message: 'Pick a reason for the big change in the add-on pages' });
  }
  return out;
}

export interface ChangeSummary {
  /** Fields the teacher changed. */
  edits: number;
  disputes: number;
  /** Items a monitor has to check (auto-accepted edits and "stopped at" do not count). */
  forReview: number;
}

export function summarizeChanges(
  session: Session,
  edits: Edits,
  disputes: Disputes,
  config: ScoringConfig = scoringConfig,
): ChangeSummary {
  let count = 0;
  let forReview = 0;
  if (attendanceEdited(session, edits)) {
    count++;
    forReview++;
  }
  const lesson = !noLessonStatuses.has(resolveAttendance(session, edits));
  if (lesson) {
    const main = resolveBook(session.mainBook, edits.main, config);
    count += Number(main.unitEdited) + Number(main.rangeEdited) + Number(main.stoppedEdited);
    if (main.review === 'needs_review') forReview++;
    const taughtEdited = addonTaught(session.addonBook, edits) !== session.addonBook.taughtSystem;
    count += Number(taughtEdited);
    if (addonTaught(session.addonBook, edits)) {
      const addon = resolveBook(session.addonBook, edits.addon, config);
      count += Number(addon.unitEdited) + Number(addon.rangeEdited) + Number(addon.stoppedEdited);
      if (addon.review === 'needs_review') forReview++;
    }
  }
  const disputeCount = Object.keys(disputes).length;
  return { edits: count, disputes: disputeCount, forReview: forReview + disputeCount };
}
