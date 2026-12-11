import { scoringConfig, type ScoringConfig } from './config';
import {
  clamp,
  drops,
  firstJoin,
  gaps,
  lastLeave,
  overlapMinutes,
  poorMinutes,
  round2,
  totalMinutes,
} from './derive';
import { addonTaught, attendanceEdited, resolveAttendance, resolveBook } from './edits';
import type {
  AttendanceStatus,
  ComponentId,
  ComponentResult,
  Deduction,
  Disputes,
  Edits,
  MonthEntry,
  ReportStatus,
  ScoreResult,
  Session,
} from './types';

/** Statuses where only Punctuality and Report are scored. */
const noClassStatuses: ReadonlySet<AttendanceStatus> = new Set(['student_noshow', 'student_declined']);
/** Statuses where ending early is not the teacher's fault. */
const endedEarlyExempt: ReadonlySet<AttendanceStatus> = new Set([
  'cut_short_student',
  'student_noshow',
  'student_declined',
]);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Join band for punctuality. Returns null when the teacher is so late
 * (or never joined) that the session counts as "teacher absent".
 */
export function punctualityBand(
  join: number | null,
  config: ScoringConfig = scoringConfig,
): { score: number; label: string } | null {
  const p = config.punctuality;
  if (join === null) return null;
  if (join <= -p.earlyFullMin) return { score: config.componentMax, label: '' };
  if (join <= 0) {
    const early = Math.round(-join);
    return {
      score: p.earlyPartialScore,
      label: early > 0 ? `Joined ${early} min early (aim for ${p.earlyFullMin}+)` : 'Joined right at the start time',
    };
  }
  const late = Math.ceil(join);
  if (late > p.absentAfterLateMin) return null;
  const band = p.lateBands.find((b) => late <= b.maxLate);
  return band ? { score: band.score, label: `Joined ${late} min late` } : null;
}

export function buildComponent(
  id: ComponentId,
  weight: number,
  deductions: Deduction[],
  config: ScoringConfig,
): ComponentResult {
  const start = config.componentMax;
  const raw = start + deductions.reduce((s, d) => s + d.points, 0);
  const score = round2(clamp(raw, config.componentMin, config.componentMax));
  return { id, weight, start, score, weighted: round2(score * weight), deductions };
}

function punctualityDeductions(
  session: Session,
  attendance: AttendanceStatus,
  join: number,
  config: ScoringConfig,
): Deduction[] {
  const p = config.punctuality;
  const out: Deduction[] = [];
  const band = punctualityBand(join, config);
  if (band && band.score < config.componentMax)
    out.push({ label: band.label, points: band.score - config.componentMax, at: Math.max(0, Math.round(join)) });

  for (const gap of gaps(session.connections.teacher)) {
    if (gap.minutes > p.midLeaveMinMinutes)
      out.push({ label: `Left the class for ${Math.round(gap.minutes)} min`, points: -p.midLeavePenalty, at: gap.at });
  }

  const leave = lastLeave(session.connections.teacher);
  const duration = session.schedule.durationMin;
  if (leave !== null && leave < duration && !endedEarlyExempt.has(attendance)) {
    const early = duration - leave;
    const blocks = Math.floor(early / 5);
    if (blocks > 0)
      out.push({
        label: `Ended the class ${Math.round(early)} min early`,
        points: -p.endedEarlyPenaltyPer5Min * blocks,
        at: leave,
      });
  }
  return out;
}

function teachingDeductions(session: Session, config: ScoringConfig): Deduction[] {
  const t = config.teaching;
  const out: Deduction[] = [];
  const pct = session.speakingPct;
  if (pct < t.speakingVeryLowPct)
    out.push({ label: `You spoke for ${pct}% of the class`, points: -t.speakingVeryLowPenalty, signal: 'speaking' });
  else if (pct < t.speakingLowPct)
    out.push({
      label: `You spoke for ${pct}% of the class (aim for ${t.speakingLowPct}%+)`,
      points: -t.speakingLowPenalty,
      signal: 'speaking',
    });

  for (const s of session.silences) {
    if (s.minutes > t.silenceLongMin)
      out.push({ label: `Silence of ${s.minutes} min`, points: -t.silenceLongPenalty, at: s.at, signal: 'silences' });
    else if (s.minutes > t.silenceMin)
      out.push({ label: `Silence of ${s.minutes} min`, points: -t.silencePenalty, at: s.at, signal: 'silences' });
  }

  const slow = session.slowReplies.length - t.slowRepliesFree;
  if (slow > 0)
    out.push({
      label: `${plural(session.slowReplies.length, 'slow reply')} (first ${t.slowRepliesFree} don't count)`,
      points: -t.slowReplyPenalty * slow,
      at: session.slowReplies[t.slowRepliesFree]?.at,
      signal: 'slow_replies',
    });

  const classMin = classMinutes(session);
  if (classMin > 0 && session.bookShownMin / classMin < t.bookShownMinShare)
    out.push({
      label: `Book shown for ${session.bookShownMin} of ${classMin} min`,
      points: -t.bookShownPenalty,
      signal: 'book_shown',
    });

  const tabs = session.tabLeaves.length - t.tabLeavesFree;
  if (tabs > 0)
    out.push({
      label: `Left the class tab ${plural(session.tabLeaves.length, 'time')} (first ${t.tabLeavesFree} doesn't count)`,
      points: -t.tabLeavePenalty * tabs,
      at: session.tabLeaves[t.tabLeavesFree]?.at,
      signal: 'tab_leaves',
    });
  // Camera is optional and never affects the score.
  return out;
}

/** Minutes the teacher and student were both in class, within the scheduled time. */
export function classMinutes(session: Session): number {
  return Math.round(
    overlapMinutes(session.connections.teacher, session.connections.student, {
      from: 0,
      to: session.schedule.durationMin,
    }),
  );
}

export function teacherConnectionRed(session: Session, config: ScoringConfig = scoringConfig): boolean {
  const c = config.conduct;
  const net = session.network.teacher;
  return poorMinutes(net) >= c.connectionRedPoorMin || drops(net) >= c.connectionRedDrops;
}

function conductDeductions(session: Session, config: ScoringConfig): Deduction[] {
  const c = config.conduct;
  const out: Deduction[] = [];
  const noise = Math.round(totalMinutes(session.noise));
  const noiseAt = session.noise[0]?.from;
  if (noise > c.noiseHighMin)
    out.push({ label: `${noise} min of background noise`, points: -c.noiseHighPenalty, at: noiseAt, signal: 'noise' });
  else if (noise >= c.noiseLowMin)
    out.push({ label: `${noise} min of background noise`, points: -c.noiseLowPenalty, at: noiseAt, signal: 'noise' });

  for (const t of session.tiredSigns)
    out.push({ label: 'Sign of tiredness', points: -c.tiredSignPenalty, at: t.at, signal: 'tired_signs' });

  if (teacherConnectionRed(session, config)) {
    const n = drops(session.network.teacher);
    out.push({
      label: `Unstable connection (${plural(n, 'drop')})`,
      points: -c.connectionRedPenalty,
      at: session.network.teacher.find((s) => s.quality === 'poor')?.from,
      signal: 'teacher_connection',
    });
  }
  return out;
}

function curriculumDeductions(session: Session, edits: Edits, config: ScoringConfig): Deduction[] {
  const c = config.curriculum;
  const out: Deduction[] = [];
  const main = resolveBook(session.mainBook, edits.main, config);
  const taught = addonTaught(session.addonBook, edits);
  const addon = taught ? resolveBook(session.addonBook, edits.addon, config) : null;

  const mismatch = [main, addon].find((b) => b && (b.review === 'needs_review' || b.review === 'mismatch'));
  if (mismatch) {
    const which = mismatch === main ? 'Main book' : 'Add-on book';
    out.push({
      label: `${which} doesn't match the book record yet (until a monitor checks)`,
      points: c.mismatchProvisionalScore - config.componentMax,
      pending: true,
    });
  }

  if (!taught && session.addonBook.scheduledToday && c.addonRequiredEveryClass)
    out.push({ label: 'Add-on book was scheduled but not taught', points: -c.addonSkippedPenalty });

  const revision =
    edits.main?.unitReason === 'revision' ||
    edits.main?.rangeReason === 'revision' ||
    (taught && (edits.addon?.unitReason === 'revision' || edits.addon?.rangeReason === 'revision'));
  if (revision && session.revisionsThisMonth >= c.revisionCapPerMonth)
    out.push({
      label: `Revision beyond the monthly limit of ${c.revisionCapPerMonth}`,
      points: -c.revisionOverCapPenalty,
    });
  return out;
}

function reportDeductions(status: ReportStatus, config: ScoringConfig): Deduction[] {
  if (status !== 'auto_submitted') return [];
  return [
    {
      label: 'Submitted automatically after the 2-hour deadline',
      points: config.report.autoSubmittedScore - config.report.onTimeScore,
    },
  ];
}

/**
 * Provisional session score from meeting data, the teacher's edits and disputes.
 * Disputed deductions stay in the score (marked) until a monitor decides.
 */
export function calculateScore(
  session: Session,
  edits: Edits = {},
  disputes: Disputes = {},
  config: ScoringConfig = scoringConfig,
  status: ReportStatus = session.status,
): ScoreResult {
  const join = firstJoin(session.connections.teacher);
  const band = punctualityBand(join, config);
  let attendance = resolveAttendance(session, edits);
  if (!band) attendance = 'teacher_absent';

  const hasDisputes = Object.keys(disputes).length > 0;
  const base = { attendance, components: [] as ComponentResult[] };

  if (attendance === 'teacher_absent' || attendance === 'rescheduled') {
    return {
      ...base,
      mode: 'not_scored',
      total: null,
      paid: attendance === 'teacher_absent' ? false : session.paid,
      provisional: attendanceEdited(session, edits),
      notScoredReason:
        attendance === 'rescheduled'
          ? 'Rescheduled classes are not scored.'
          : `You joined more than ${config.punctuality.absentAfterLateMin} min late, so this counts as teacher absent. It is not scored or paid.`,
    };
  }

  const leave = lastLeave(session.connections.teacher) ?? 0;
  const studentJoined = session.connections.student.length > 0;
  if (attendance === 'student_noshow' && !studentJoined && leave < config.noShow.waitMin) {
    return {
      ...base,
      mode: 'left_before_wait',
      total: config.noShow.leftBeforeWaitScore,
      paid: false,
      provisional: attendanceEdited(session, edits) || hasDisputes,
      notScoredReason: `You left after ${Math.round(leave)} min. When a student doesn't join, wait at least ${config.noShow.waitMin} min to be paid. This session scores ${config.noShow.leftBeforeWaitScore}.`,
    };
  }

  const mark = (ds: Deduction[]) => ds.map((d) => (d.signal && disputes[d.signal] ? { ...d, disputed: true } : d));
  const punctuality = mark(punctualityDeductions(session, attendance, join!, config));
  const report = reportDeductions(status, config);

  let components: ComponentResult[];
  let mode: ScoreResult['mode'];
  if (noClassStatuses.has(attendance)) {
    mode = 'no_class';
    const w = config.weights.noClass;
    components = [
      buildComponent('punctuality', w.punctuality, punctuality, config),
      buildComponent('report', w.report, report, config),
    ];
  } else {
    mode = 'held';
    const w = config.weights.held;
    components = [
      buildComponent('punctuality', w.punctuality, punctuality, config),
      buildComponent('teaching', w.teaching, mark(teachingDeductions(session, config)), config),
      buildComponent('curriculum', w.curriculum, curriculumDeductions(session, edits, config), config),
      buildComponent('conduct', w.conduct, mark(conductDeductions(session, config)), config),
      buildComponent('report', w.report, report, config),
    ];
  }

  const total = round2(components.reduce((s, c) => s + c.score * c.weight, 0));
  const pending = components.some((c) => c.deductions.some((d) => d.pending || d.disputed));
  return {
    ...base,
    attendance,
    mode,
    total,
    components,
    paid: session.paid,
    provisional: pending || hasDisputes || attendanceEdited(session, edits),
  };
}

/** The single biggest weighted drop, for the "Biggest drop today" line. */
export function biggestDrop(result: ScoreResult): { deduction: Deduction; component: ComponentId } | null {
  let best: { deduction: Deduction; component: ComponentId; weighted: number } | null = null;
  for (const c of result.components) {
    for (const d of c.deductions) {
      const weighted = d.points * c.weight;
      if (!best || weighted < best.weighted) best = { deduction: d, component: c.id, weighted };
    }
  }
  return best ? { deduction: best.deduction, component: best.component } : null;
}

/** Monthly average of scored sessions; no-class sessions count at half weight. */
export function monthlyAverage(entries: MonthEntry[], config: ScoringConfig = scoringConfig): number | null {
  let sum = 0;
  let weight = 0;
  for (const e of entries) {
    const w = e.kind === 'no_class' ? config.monthly.noClassWeight : 1;
    sum += e.score * w;
    weight += w;
  }
  return weight ? round2(sum / weight) : null;
}

/** Month entries including today's provisional score, when it is scored. */
export function monthWithToday(session: Session, result: ScoreResult): MonthEntry[] {
  if (result.total === null) return session.month;
  return [
    ...session.month,
    {
      date: session.schedule.startAt.slice(0, 10),
      score: result.total,
      kind: result.mode === 'held' ? 'held' : 'no_class',
    },
  ];
}

export interface DeductionTier {
  deductionPkr: number;
  removesStudent: boolean;
}

export function deductionTier(avg: number, config: ScoringConfig = scoringConfig): DeductionTier {
  for (const t of config.monthly.tiers) {
    if (t.inclusive ? avg <= t.limit : avg < t.limit)
      return { deductionPkr: t.deductionPkr, removesStudent: t.removesStudent };
  }
  return { deductionPkr: 0, removesStudent: false };
}

export function ringTone(score: number | null, config: ScoringConfig = scoringConfig): 'success' | 'warning' | 'danger' | 'muted' {
  if (score === null) return 'muted';
  if (score >= config.ring.green) return 'success';
  if (score >= config.ring.amber) return 'warning';
  return 'danger';
}
