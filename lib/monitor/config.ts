import { scoringConfig, type Widen } from '@/lib/report/config';

/**
 * Salary deduction tiers by monthly average review score. Checked from the
 * lowest limit up; the first tier the average is below applies. Only one
 * deduction is made. Shared shape with the teacher page's monthly tiers.
 */
export const salaryDeductionTiers = [
  { below: 2.5, deductionPkr: 2000 },
  { below: 3, deductionPkr: 1500 },
  { below: 3.5, deductionPkr: 1000 },
  { below: 4, deductionPkr: 500 },
] as const;

/** Every number the monitor review uses. */
export const monitorConfig = {
  componentMax: 5,
  componentMin: 1,

  /** The monitor's review quality: 3 parts only. */
  weights: { timeliness: 0.35, accuracy: 0.5, live: 0.15 },

  timeliness: {
    /** Hours after class end (inclusive upper bound) → score. Later than the last = `lateScore`. */
    bands: [
      { maxHours: 4, score: 5 },
      { maxHours: 12, score: 3 },
      { maxHours: 24, score: 2 },
    ],
    lateScore: 1,
    redFlagDecideWithinHours: 1,
    redFlagLatePenalty: 2,
    reviewWithinHours: 4,
  },

  /** Clicking a timeline marker starts this many minutes before it (10 s). */
  seekLeadMin: 10 / 60,
  /** Window around a flag: the video's "Red flag moment" caption and the silent playback log. */
  flagWindowMin: 1,

  accuracy: {
    /** Each overturned decision (teacher change, dispute, negative sign). */
    overturnedPenalty: 2,
    /** A rating this many points or more away from admin's counts as wrong. */
    ratingDiffThreshold: 2,
    ratingDiffPenalty: 2,
    /** Red flag wrongly rejected or missed: Accuracy becomes this. */
    redFlagErrorScore: 1,
  },

  live: {
    /** Minutes from the alert to joining (inclusive upper bound) → score. */
    bands: [
      { maxMinutes: 3, score: 5 },
      { maxMinutes: 6, score: 3 },
    ],
    lateScore: 1,
    noAlertScore: 5,
    alreadyInClassScore: 5,
  },

  /** What raises a live alert (shown in the help text). */
  liveAlertTriggers: { teacherNotJoinedMin: 3, silenceMin: 3 },

  warnings: {
    veryQuickMinutes: 2,
    sameRatingsShare: 0.8,
    sameRatingsWindow: 20,
    approvingEverythingWindow: 20,
  },

  /** A class not reviewed within this many hours scores 1 (server-side). */
  missedReviewHours: 24,
  /** Admin escalation: not reviewed after this many hours → escalated (overdue starts at timeliness.reviewWithinHours). */
  escalateAfterHours: 12,

  /**
   * Admin audit sampling. Every confirmed red flag is always audited; other
   * reviews are sampled at `randomRate`, or `overturnedBeforeRate` for monitors
   * the admin has overturned before.
   */
  audit: { randomRate: 0.1, overturnedBeforeRate: 0.25, allConfirmedRedFlags: true },
  missedReviewScore: 1,

  /** Feedback to the teacher is required when any rating is this or lower. */
  feedbackRequiredAtOrBelowRating: 2,

  /**
   * Shown in the ⓘ help texts ("a confirmed red flag makes the class score 1").
   * Note: the teacher's class-score engine does not apply this yet.
   */
  redFlagConfirmedClassScore: 1,

  /** Each negative sign: −1 Conduct on the teacher's class score. */
  negativeSignConductPenalty: 1,

  textMax: 300,
  otherTextMax: 120,

  ring: { green: 4, amber: 3.5 },

  salaryDeductionTiers,
  /** Same leave rules as teachers. */
  leave: scoringConfig.monthly.leave,
} as const;

export type MonitorConfig = Widen<typeof monitorConfig>;
