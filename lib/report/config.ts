import type { ComponentId } from './types';

/**
 * Every number the scoring engine uses lives here so admins can tune it later.
 * Each component starts at `componentMax`, cannot go below `componentMin`,
 * and the session score is rounded to 2 decimals.
 */
export const scoringConfig = {
  componentMax: 5,
  componentMin: 1,

  weights: {
    held: { punctuality: 0.2, teaching: 0.25, curriculum: 0.2, conduct: 0.25, report: 0.1 },
    noClass: { punctuality: 0.7, report: 0.3 },
    /** Used instead of `held` when includeMonitorQualityInClassScore is true. */
    heldWithQuality: { punctuality: 0.15, teaching: 0.2, curriculum: 0.15, conduct: 0.2, quality: 0.2, report: 0.1 },
  } satisfies {
    held: Record<Exclude<ComponentId, 'quality'>, number>;
    heldWithQuality: Record<ComponentId, number>;
    noClass: Partial<Record<ComponentId, number>>;
  },

  /**
   * When true, the average of the monitor's 5 teaching ratings becomes the
   * Teaching quality component of the class score (weights: heldWithQuality).
   */
  includeMonitorQualityInClassScore: false as boolean,

  punctuality: {
    /** Minutes before the start, inclusive, for a full score. */
    earlyFullMin: 5,
    earlyPartialScore: 4.5,
    /** Upper bound of late minutes (inclusive) → score. */
    lateBands: [
      { maxLate: 3, score: 4 },
      { maxLate: 6, score: 3 },
      { maxLate: 10, score: 2 },
    ],
    /** Later than this many minutes = teacher absent (not scored). */
    absentAfterLateMin: 10,
    midLeaveMinMinutes: 1,
    midLeavePenalty: 0.5,
    endedEarlyPenaltyPer5Min: 0.5,
  },

  teaching: {
    speakingLowPct: 25,
    speakingLowPenalty: 0.5,
    speakingVeryLowPct: 15,
    speakingVeryLowPenalty: 1.5,
    silenceMin: 3,
    silencePenalty: 0.5,
    silenceLongMin: 6,
    silenceLongPenalty: 1.5,
    slowRepliesFree: 2,
    slowReplyPenalty: 0.25,
    bookShownMinShare: 0.5,
    bookShownPenalty: 1,
    tabLeavesFree: 1,
    tabLeavePenalty: 0.25,
  },

  curriculum: {
    mismatchProvisionalScore: 3,
    addonRequiredEveryClass: true,
    addonSkippedPenalty: 1,
    revisionCapPerMonth: 4,
    revisionOverCapPenalty: 1,
    /** A page/verse edit within this distance of the log still matches. */
    logMatchTolerance: 2,
    /** A page/verse edit further than this from the system value needs a reason. */
    rangeReasonThreshold: 2,
  },

  conduct: {
    noiseLowMin: 3,
    noiseLowPenalty: 0.5,
    noiseHighMin: 10,
    noiseHighPenalty: 1,
    tiredSignPenalty: 0.5,
    /** Teacher-side connection counts as red at this many poor minutes, or this many drops. */
    connectionRedPoorMin: 3,
    connectionRedDrops: 3,
    connectionRedPenalty: 0.5,
  },

  report: {
    onTimeScore: 5,
    autoSubmittedScore: 3,
    deadlineHours: 2,
  },

  noShow: {
    /** Teacher must wait this long for a student who doesn't join. */
    waitMin: 15,
    leftBeforeWaitScore: 1,
  },

  monthly: {
    noClassWeight: 0.5,
    tiers: [
      // Checked in order; the first tier the average falls into applies.
      { limit: 3, inclusive: true, deductionPkr: 1000, removesStudent: true },
      { limit: 4, inclusive: false, deductionPkr: 1000, removesStudent: false },
      { limit: 4.5, inclusive: false, deductionPkr: 500, removesStudent: false },
    ],
    leave: { freeDays: 2, perDayPkr: 500, reassignAfterDays: 5 },
  },

  ring: { green: 4.5, amber: 4 },
} as const;

/** Widens `as const` literals so an admin-edited copy (Settings) has the same type. */
export type Widen<T> = T extends number
  ? number
  : T extends boolean
    ? boolean
    : T extends string
      ? string
      : T extends readonly (infer U)[]
        ? readonly Widen<U>[]
        : { -readonly [K in keyof T]: Widen<T[K]> };

export type ScoringConfig = Widen<typeof scoringConfig>;
