import { clamp, round2 } from '@/lib/report/derive';
import { monitorConfig, type MonitorConfig } from './config';
import type { AuditResult, MonitorSession, Observation, PastReview, ReviewDraft } from './types';

const HOUR = 3_600_000;
const MIN = 60_000;

/** The monitor's review quality has 3 parts only. */
export type ReviewComponentId = 'timeliness' | 'accuracy' | 'live';

export const reviewComponentLabels: Record<ReviewComponentId, string> = {
  timeliness: 'Timeliness',
  accuracy: 'Accuracy',
  live: 'Live response',
};

export const reviewComponentHints: Record<ReviewComponentId, string> = {
  timeliness: 'How fast you submit the review after the class ends',
  accuracy: 'Whether your marks and decisions hold up when admin re-checks them',
  live: 'How fast you join a class after a live alert',
};

export interface ReviewScoreInput {
  /** ms the review was (or would be) submitted. */
  submittedAt: number;
  /** ms each red flag verdict was made. */
  redFlagDecidedAt: number[];
  /** Admin audit; null while pending. */
  audit: AuditResult | null;
  /**
   * Each live alert raised during the class, with when the monitor joined (ms).
   * A join at or before the alert means the monitor was already in the class.
   */
  liveAlerts: { raisedAt: number; joinedAt: number | null }[];
}

export interface ReviewScoreSession {
  /** ms the class ended (scheduled start + duration). */
  classEndAt: number;
}

export interface ReviewDeduction {
  label: string;
  points: number;
}

export interface ReviewComponentResult {
  id: ReviewComponentId;
  weight: number;
  start: number;
  score: number;
  weighted: number;
  /** Explains a score that isn't a plain deduction (bands, averages). */
  note?: string;
  deductions: ReviewDeduction[];
  pending?: boolean;
}

export interface ReviewScoreResult {
  total: number;
  components: ReviewComponentResult[];
  pendingAudit: boolean;
}

function component(
  id: ReviewComponentId,
  start: number,
  deductions: ReviewDeduction[],
  config: MonitorConfig,
  extra: Partial<ReviewComponentResult> = {},
): ReviewComponentResult {
  const weight = config.weights[id];
  const raw = start + deductions.reduce((s, d) => s + d.points, 0);
  const score = round2(clamp(raw, config.componentMin, config.componentMax));
  return { id, weight, start, score, weighted: round2(score * weight), deductions, ...extra };
}

const hoursLabel = (h: number) => (h < 1 ? `${Math.max(0, Math.round(h * 60))} min` : `${round2(h)} hrs`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Band score for hours after class end. Boundaries are inclusive (exactly 4 hrs = 5). */
export function timelinessBand(hours: number, config: MonitorConfig = monitorConfig): number {
  const band = config.timeliness.bands.find((b) => hours <= b.maxHours);
  return band ? band.score : config.timeliness.lateScore;
}

/** Live response for one alert: minutes from the alert to joining (≤ 0 = already in the class). */
export function liveJoinBand(minutes: number | null, config: MonitorConfig = monitorConfig): number {
  if (minutes === null) return config.live.lateScore;
  if (minutes <= 0) return config.live.alreadyInClassScore;
  const band = config.live.bands.find((b) => minutes <= b.maxMinutes);
  return band ? band.score : config.live.lateScore;
}

/** How many of the monitor's ratings are `ratingDiffThreshold`+ points from admin's. Used by the admin audit. */
export function countRatingsOff(
  monitor: Partial<Record<string, number>>,
  admin: Partial<Record<string, number>>,
  config: MonitorConfig = monitorConfig,
): number {
  let n = 0;
  for (const [id, a] of Object.entries(admin)) {
    const m = monitor[id];
    if (typeof a === 'number' && typeof m === 'number' && Math.abs(a - m) >= config.accuracy.ratingDiffThreshold) n++;
  }
  return n;
}

/**
 * The monitor's review quality for one review (1–5). Pure: everything it needs
 * is in the input. Three parts: Timeliness, Accuracy, Live response.
 * Each starts at 5, never goes below 1; the total is rounded to 2 decimals.
 *
 * The monitor's ratings of the teacher are deliberately not an input: they
 * only change the teacher's class score. (Accuracy reads only how many
 * ratings admin disagreed with, from the audit.) Watch time and unfinished
 * fields are not inputs either.
 */
export function calculateMonitorReviewScore(
  review: ReviewScoreInput,
  session: ReviewScoreSession,
  config: MonitorConfig = monitorConfig,
): ReviewScoreResult {
  const t = config.timeliness;

  // Timeliness
  const hours = (review.submittedAt - session.classEndAt) / HOUR;
  const band = timelinessBand(hours, config);
  const timeDeds: ReviewDeduction[] = [];
  if (band < config.componentMax)
    timeDeds.push({ label: `Submitted ${hoursLabel(hours)} after class`, points: band - config.componentMax });
  const redFlagLimit = session.classEndAt + t.redFlagDecideWithinHours * HOUR;
  if (review.redFlagDecidedAt.some((d) => d > redFlagLimit))
    timeDeds.push({ label: `Red flag decided after ${t.redFlagDecideWithinHours} hr`, points: -t.redFlagLatePenalty });
  const timeliness = component('timeliness', config.componentMax, timeDeds, config);

  // Accuracy
  const a = review.audit;
  const ac = config.accuracy;
  let accuracy: ReviewComponentResult;
  if (!a) {
    accuracy = component('accuracy', config.componentMax, [], config, { pending: true, note: 'Pending audit' });
  } else if (a.redFlagError) {
    accuracy = component(
      'accuracy',
      config.componentMax,
      [{ label: 'Red flag wrongly rejected or missed', points: ac.redFlagErrorScore - config.componentMax }],
      config,
    );
  } else {
    const deds: ReviewDeduction[] = [];
    if (a.overturned) deds.push({ label: `${plural(a.overturned, 'decision')} overturned by admin`, points: -ac.overturnedPenalty * a.overturned });
    if (a.ratingsOff)
      deds.push({
        label: `${plural(a.ratingsOff, 'rating')} ${ac.ratingDiffThreshold}+ points from admin's`,
        points: -ac.ratingDiffPenalty * a.ratingsOff,
      });
    accuracy = component('accuracy', config.componentMax, deds, config, deds.length ? {} : { note: 'Admin agrees' });
  }

  // Live response: average of each alert's score
  let live: ReviewComponentResult;
  const alerts = review.liveAlerts;
  if (!alerts.length) {
    live = component('live', config.live.noAlertScore, [], config, { note: 'No live alert in this class' });
  } else {
    const scores = alerts.map((x) => liveJoinBand(x.joinedAt === null ? null : (x.joinedAt - x.raisedAt) / MIN, config));
    const avg = round2(scores.reduce((s, v) => s + v, 0) / scores.length);
    const describe = (x: (typeof alerts)[number]) => {
      if (x.joinedAt === null) return 'not joined';
      const m = (x.joinedAt - x.raisedAt) / MIN;
      return m <= 0 ? 'already in the class' : `joined after ${round2(m)} min`;
    };
    const deds: ReviewDeduction[] =
      avg < config.componentMax
        ? [
            {
              label:
                alerts.length === 1
                  ? `Live alert: ${describe(alerts[0]!)}`
                  : `${alerts.length} live alerts (${alerts.map((x, i) => `${describe(x)} → ${scores[i]}`).join(', ')}), averaged`,
              points: round2(avg - config.componentMax),
            },
          ]
        : [];
    live = component('live', config.componentMax, deds, config, {
      note: alerts.length === 1 ? `Live alert: ${describe(alerts[0]!)}` : `Average of ${alerts.length} live alerts`,
    });
  }

  const components = [timeliness, accuracy, live];
  const total = round2(components.reduce((s, c) => s + c.score * c.weight, 0));
  return { total, components, pendingAudit: !a };
}

/**
 * Builds the score input from a review. Only red-flag decision times, the
 * live-join time and the audit are read: ratings, text fields and watch
 * progress never reach the monitor's score.
 */
export function reviewScoreInput(
  ms: Pick<MonitorSession, 'redFlags' | 'liveAlerts' | 'audit'>,
  draft: Pick<ReviewDraft, 'redFlags'>,
  obs: Pick<Observation, 'liveJoinedAt'>,
  submittedAt: number,
): ReviewScoreInput {
  return {
    submittedAt,
    redFlagDecidedAt: ms.redFlags
      .map((f) => draft.redFlags[f.id])
      .filter((d) => d?.verdict && d.decidedAt)
      .map((d) => d!.decidedAt!),
    audit: ms.audit,
    liveAlerts: ms.liveAlerts.map((x) => ({ raisedAt: new Date(x.raisedAt).getTime(), joinedAt: obs.liveJoinedAt })),
  };
}

/* ---------- Quality warnings (no score change on this page) ---------- */

export type QualityWarningId = 'very_quick' | 'same_ratings' | 'approving_everything';

export const qualityWarningLabels: Record<QualityWarningId, string> = {
  very_quick: 'Very quick review',
  same_ratings: 'Same ratings every time',
  approving_everything: 'Approving everything',
};

export const qualityWarningHints: Record<QualityWarningId, string> = {
  very_quick: 'Submitted less than 2 min after you stopped watching.',
  same_ratings: 'You gave all five ratings the same in more than 80% of your last 20 reviews.',
  approving_everything: 'You approved every teacher change in your last 20 reviews.',
};

export function reviewQualityWarnings(
  current: {
    submittedAt: number;
    lastPlayedAt: number | null;
    teacherChangesTotal: number;
    teacherChangesApproved: number;
  },
  recent: PastReview[],
  config: MonitorConfig = monitorConfig,
): QualityWarningId[] {
  const w = config.warnings;
  const out: QualityWarningId[] = [];
  if (current.lastPlayedAt !== null && current.submittedAt - current.lastPlayedAt < w.veryQuickMinutes * MIN)
    out.push('very_quick');

  // Based only on the last 20 submitted reviews, never on the current one.
  const last = recent.slice(0, w.sameRatingsWindow);
  if (last.length >= w.sameRatingsWindow && last.filter((r) => r.allRatingsSame).length / last.length > w.sameRatingsShare)
    out.push('same_ratings');

  // The last N reviews, counting this one when it has teacher changes.
  const window: { total: number; approved: number }[] = [
    ...(current.teacherChangesTotal
      ? [{ total: current.teacherChangesTotal, approved: current.teacherChangesApproved }]
      : []),
    ...recent.map((r) => ({ total: r.teacherChangesTotal, approved: r.teacherChangesApproved })),
  ].slice(0, w.approvingEverythingWindow);
  const total = window.reduce((s, r) => s + r.total, 0);
  const approved = window.reduce((s, r) => s + r.approved, 0);
  if (window.length >= w.approvingEverythingWindow && total > 0 && approved === total) out.push('approving_everything');
  return out;
}

/** The single monthly salary deduction for an average review score. */
export function monitorSalaryDeduction(avg: number, config: MonitorConfig = monitorConfig): number {
  for (const t of config.salaryDeductionTiers) if (avg < t.below) return t.deductionPkr;
  return 0;
}
