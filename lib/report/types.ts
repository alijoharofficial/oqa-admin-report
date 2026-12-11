/**
 * Domain types for the teacher post-session report.
 * All times inside a session are minute offsets from the scheduled start
 * (negative = before the class started), so the engine never touches dates.
 */

export type AttendanceStatus =
  | 'held'
  | 'held_short'
  | 'student_declined'
  | 'student_noshow'
  | 'student_late'
  | 'cut_short_student'
  | 'cut_short_teacher'
  | 'rescheduled'
  | 'student_inactive'
  | 'teacher_absent';

export type ReportStatus = 'draft' | 'submitted' | 'under_review' | 'approved' | 'auto_submitted';

export type NetworkQuality = 'good' | 'fair' | 'poor';

/** A period one side was connected to the class. */
export interface Span {
  from: number;
  to: number;
}

export interface NetworkSample extends Span {
  quality: NetworkQuality;
}

export interface Silence {
  at: number;
  minutes: number;
}

export interface MinuteEvent {
  at: number;
}

export type MainBookKind = 'quran' | 'foundation';
export type AddonBookKind = 'fundamentals' | 'duas' | 'arabic';
export type BookKind = MainBookKind | AddonBookKind;

/** A position in a book: which surah/lesson and which verses/pages. */
export interface BookPosition {
  unit: number;
  from: number;
  to: number;
  stoppedAt: number;
}

export interface BookLogEntry {
  unit: number;
  from: number;
  to: number;
}

export interface BookProgress {
  current: number;
  total: number;
  /** 0 = on track, > 0 = behind by N days. */
  daysBehind: number;
}

export interface BookRecord {
  kind: BookKind;
  /** What the system filled in for today. */
  system: BookPosition;
  /** What the book viewer recorded on screen, if anything. */
  log: BookLogEntry | null;
  progress: BookProgress;
}

export interface AddonBookRecord extends BookRecord {
  kind: AddonBookKind;
  /** The add-on was scheduled for this class. */
  scheduledToday: boolean;
  /** What the system detected for "taught today". */
  taughtSystem: boolean;
}

export interface MonthEntry {
  date: string;
  score: number;
  /** No-show sessions count at half weight in the monthly average. */
  kind: 'held' | 'no_class';
}

export interface Session {
  id: string;
  student: { name: string; level: string };
  teacher: { name: string; timezone: string };
  schedule: {
    /** ISO date-time of the scheduled start. */
    startAt: string;
    durationMin: number;
    /** Student's timezone, shown for reference only. */
    studentTimezone: string;
  };
  connections: { teacher: Span[]; student: Span[] };
  network: { teacher: NetworkSample[]; student: NetworkSample[] };
  /** Teacher's share of speaking time, 0 to 100. */
  speakingPct: number;
  silences: Silence[];
  slowReplies: MinuteEvent[];
  /** Background noise on the teacher's side. */
  noise: Span[];
  tabLeaves: MinuteEvent[];
  /** Confirmed yawning or sleep signs on the teacher's side. */
  tiredSigns: MinuteEvent[];
  cameraOn: boolean;
  bookShownMin: number;
  mainBook: BookRecord & { kind: MainBookKind };
  addonBook: AddonBookRecord;
  autoAttendance: AttendanceStatus;
  /** Revision lessons already used this month (before today). */
  revisionsThisMonth: number;
  month: MonthEntry[];
  paid: boolean;
  paidReason: string;
  /** ISO date-time the report must be submitted by. */
  deadlineAt: string;
  status: ReportStatus;
}

/* ---------- Teacher input ---------- */

export type AttendanceReason =
  | 'didnt_want_class'
  | 'student_internet'
  | 'my_internet'
  | 'parent_reschedule'
  | 'student_inactive'
  | 'other';

export type LessonReason = 'wrong_lesson' | 'revision' | 'continued_previous' | 'not_ready';

export interface AttendanceEdit {
  value: AttendanceStatus;
  reason?: AttendanceReason;
  otherText?: string;
}

export interface BookEdit {
  unit?: number;
  from?: number;
  to?: number;
  stoppedAt?: number;
  unitReason?: LessonReason;
  rangeReason?: LessonReason;
}

export interface AddonEdit extends BookEdit {
  taught?: boolean;
}

export interface Edits {
  attendance?: AttendanceEdit;
  main?: BookEdit;
  addon?: AddonEdit;
}

export type SignalId =
  | 'teacher_connection'
  | 'student_connection'
  | 'book_shown'
  | 'speaking'
  | 'silences'
  | 'slow_replies'
  | 'noise'
  | 'tab_leaves'
  | 'tired_signs'
  | 'camera';

export interface Dispute {
  reason: string;
  otherText?: string;
}

export type Disputes = Partial<Record<SignalId, Dispute>>;

export type ConcernCategory =
  | 'student_behaviour'
  | 'parent_issue'
  | 'technical'
  | 'wrong_schedule'
  | 'safeguarding'
  | 'other';

export interface Concern {
  id: string;
  category: ConcernCategory;
  text: string;
  urgent: boolean;
}

/* ---------- Engine output ---------- */

/** 'quality' is the monitor's Teaching quality, used only when scoringConfig.includeMonitorQualityInClassScore is on. */
export type ComponentId = 'punctuality' | 'teaching' | 'curriculum' | 'conduct' | 'quality' | 'report';

export interface Deduction {
  label: string;
  /** Component points, negative. */
  points: number;
  /** Minute of class it happened, if known. */
  at?: number;
  signal?: SignalId;
  disputed?: boolean;
  /** Provisional while a monitor checks it. */
  pending?: boolean;
}

export interface ComponentResult {
  id: ComponentId;
  weight: number;
  /** Starting score, normally 5. Punctuality starts from its join band. */
  start: number;
  score: number;
  weighted: number;
  deductions: Deduction[];
}

export type ScoreMode = 'held' | 'no_class' | 'left_before_wait' | 'not_scored';

export interface ScoreResult {
  mode: ScoreMode;
  attendance: AttendanceStatus;
  /** null when the session is not scored. */
  total: number | null;
  components: ComponentResult[];
  notScoredReason?: string;
  paid: boolean;
  /** Edits or disputes still waiting for a monitor. */
  provisional: boolean;
}
