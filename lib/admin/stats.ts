import { firstJoin, lastLeave } from '@/lib/report/derive';
import { reviewQualityWarnings, type QualityWarningId, type ReviewComponentId } from '@/lib/monitor';
import { classEndMs, classScore, missedBy, monitorReviewScores, reviewBucket, reviewQuality, average, type Configs, type ReviewBucket } from './scores';
import { effectiveFlagDecision } from './scores';
import type { AdminClass, AuditQueueItem, Issue, Monitor, RedFlagCase, Teacher } from './types';

export const ADMIN_TZ = 'Asia/Karachi';
const DAY = 86_400_000;
const MIN = 60_000;

/* ---------- Date ranges ---------- */

export type RangeId = 'today' | 'yesterday' | 'week' | 'month' | 'custom';

export interface DateRange {
  id: RangeId;
  /** YYYY-MM-DD, inclusive, in the admin's timezone. */
  from: string;
  to: string;
}

export const rangeLabels: Record<RangeId, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  week: 'This week',
  month: 'This month',
  custom: 'Custom',
};

export function dayKey(ms: number, tz: string = ADMIN_TZ): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(ms));
}

export function rangeFor(id: RangeId, now: number, custom?: { from: string; to: string }, tz: string = ADMIN_TZ): DateRange {
  const today = dayKey(now, tz);
  switch (id) {
    case 'today':
      return { id, from: today, to: today };
    case 'yesterday': {
      const y = dayKey(now - DAY, tz);
      return { id, from: y, to: y };
    }
    case 'week': {
      // Monday-start week.
      const wd = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
      return { id, from: dayKey(now - wd * DAY, tz), to: today };
    }
    case 'month':
      return { id, from: `${today.slice(0, 7)}-01`, to: today };
    case 'custom':
      return { id, from: custom?.from ?? today, to: custom?.to ?? today };
  }
}

export function classDay(cls: AdminClass, tz: string = ADMIN_TZ): string {
  return dayKey(new Date(cls.ms.session.schedule.startAt).getTime(), tz);
}

export function inRange(cls: AdminClass, r: DateRange): boolean {
  const d = classDay(cls);
  return d >= r.from && d <= r.to;
}

/* ---------- Teachers ---------- */

export interface TeacherRow {
  id: string;
  name: string;
  classes: number;
  average: number | null;
  /** Daily averages across the period, oldest first (for the sparkline). */
  trend: number[];
  lateJoins: number;
  noShowWaits: number;
  /** Share of classes the teacher edited (0–1). */
  editsRate: number;
  disputesAccepted: number;
  disputesRejected: number;
  redFlags: number;
  leaveDays: number;
  probation: boolean;
  coaching: boolean;
}

export function teacherRows(classes: AdminClass[], teachers: Teacher[], cases: RedFlagCase[], range: DateRange, cfg: Configs): TeacherRow[] {
  const inR = classes.filter((c) => inRange(c, range));
  return teachers.map((t) => {
    const mine = inR.filter((c) => c.teacherId === t.id);
    const scored = mine.map((c) => ({ c, s: classScore(c, cfg, { cases }) })).filter((x) => x.s.total !== null);
    const byDay = new Map<string, number[]>();
    for (const x of scored) byDay.set(classDay(x.c), [...(byDay.get(classDay(x.c)) ?? []), x.s.total!]);
    const trend = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => average(v)!);
    let accepted = 0;
    let rejected = 0;
    for (const c of mine) {
      for (const d of Object.values(c.review.submitted?.draft.disputes ?? {})) {
        if (d?.verdict === 'approve') accepted++;
        if (d?.verdict === 'reject') rejected++;
      }
    }
    return {
      id: t.id,
      name: t.name,
      classes: mine.length,
      average: average(scored.map((x) => x.s.total!)),
      trend,
      lateJoins: mine.filter((c) => (firstJoin(c.ms.session.connections.teacher) ?? 99) > 0).length,
      noShowWaits: mine.filter(
        (c) => c.ms.session.autoAttendance === 'student_noshow' && (lastLeave(c.ms.session.connections.teacher) ?? 0) >= cfg.scoring.noShow.waitMin,
      ).length,
      editsRate: mine.length ? mine.filter((c) => Object.keys(c.ms.teacherReport.edits).length > 0).length / mine.length : 0,
      disputesAccepted: accepted,
      disputesRejected: rejected,
      redFlags: cases.filter((x) => mine.some((c) => c.id === x.classId)).length,
      leaveDays: t.leaveDays,
      probation: t.probation,
      coaching: t.coaching,
    };
  });
}

/* ---------- Monitors ---------- */

export interface MonitorRow {
  id: string;
  name: string;
  reviewsDone: number;
  /** Average review quality, missed reviews counting as 1. */
  average: number | null;
  parts: Record<ReviewComponentId, number | null>;
  overdue: number;
  missed: number;
  warnings: QualityWarningId[];
  /** Reviews submitted within 2 min of stopping the recording. */
  tooFast: number;
  overturned: number;
}

export function monitorRows(classes: AdminClass[], monitors: Monitor[], range: DateRange, now: number, cfg: Configs): MonitorRow[] {
  const inR = classes.filter((c) => inRange(c, range));
  return monitors.map((m) => {
    const done = inR.filter((c) => c.review.submitted && c.review.monitorId === m.id && !c.review.byAdmin);
    const qualities = done.map((c) => reviewQuality(c, cfg)!);
    const part = (id: ReviewComponentId) => average(qualities.map((q) => q.components.find((x) => x.id === id)!.score));
    const scores = monitorReviewScores(inR, m.id, now, cfg);
    const open = inR.filter((c) => c.review.monitorId === m.id && !c.review.submitted);
    const tooFast = done.filter((c) => {
      const s = c.review.submitted!;
      return s.observation.lastPlayedAt !== null && s.submittedAt - s.observation.lastPlayedAt < cfg.monitor.warnings.veryQuickMinutes * MIN;
    }).length;
    const warnings = reviewQualityWarnings({ submittedAt: 0, lastPlayedAt: null, teacherChangesTotal: 0, teacherChangesApproved: 0 }, m.recentReviews, cfg.monitor);
    if (tooFast) warnings.push('very_quick');
    return {
      id: m.id,
      name: m.name,
      reviewsDone: done.length,
      average: average(scores.map((s) => s.score)),
      parts: { timeliness: part('timeliness'), accuracy: part('accuracy'), live: part('live') },
      overdue: open.filter((c) => ['overdue', 'escalated'].includes(reviewBucket(c, now, cfg))).length,
      missed: inR.filter((c) => missedBy(c, now, cfg).includes(m.id)).length,
      warnings,
      tooFast,
      overturned: done.reduce((s, c) => s + (c.audit?.result.overturned ?? 0) + (c.audit?.result.redFlagError ? 1 : 0), 0),
    };
  });
}

/* ---------- Summary: counters, digest, KPIs ---------- */

export interface Counters {
  redFlags: number;
  audits: number;
  overdue: number;
  concerns: number;
}

export interface Digest {
  day: string;
  total: number;
  held: number;
  noShows: number;
  teacherAbsences: number;
  lowScores: { classId: string; teacher: string; student: string; score: number }[];
  rejectedDisputes: number;
  redFlagsConfirmed: number;
  redFlagsRejected: number;
}

export interface Kpis {
  avgClassScore: number | null;
  avgReviewQuality: number | null;
  onTimePct: number | null;
  openRedFlags: number;
  provisional: number;
}

export function counters(classes: AdminClass[], cases: RedFlagCase[], audits: AuditQueueItem[], issues: Issue[], now: number, cfg: Configs): Counters {
  return {
    redFlags: cases.filter((c) => c.status === 'open').length,
    audits: audits.filter((a) => a.status === 'pending').length,
    overdue: classes.filter((c) => ['overdue', 'escalated', 'missed'].includes(reviewBucket(c, now, cfg))).length,
    concerns: issues.filter((i) => i.status !== 'resolved').length,
  };
}

export function digest(classes: AdminClass[], cases: RedFlagCase[], teachers: Teacher[], now: number, cfg: Configs): Digest {
  const day = dayKey(now - DAY);
  const ys = classes.filter((c) => classDay(c) === day);
  const scored = ys.map((c) => ({ c, s: classScore(c, cfg, { cases }) }));
  let rejectedDisputes = 0;
  for (const c of ys) for (const d of Object.values(c.review.submitted?.draft.disputes ?? {})) if (d?.verdict === 'reject') rejectedDisputes++;
  const flagCases = cases.filter((x) => ys.some((c) => c.id === x.classId));
  const decision = (x: RedFlagCase) => effectiveFlagDecision(classes.find((c) => c.id === x.classId)!, x, x.flagId);
  const tName = (id: string) => teachers.find((t) => t.id === id)?.name ?? id;
  return {
    day,
    total: ys.length,
    held: scored.filter((x) => x.s.result.mode === 'held').length,
    noShows: ys.filter((c) => ['student_noshow', 'student_declined'].includes(c.ms.session.autoAttendance)).length,
    teacherAbsences: scored.filter((x) => x.s.result.attendance === 'teacher_absent').length,
    lowScores: scored
      .filter((x) => x.s.total !== null && x.s.total < 3)
      .sort((a, b) => a.s.total! - b.s.total!)
      .map((x) => ({ classId: x.c.id, teacher: tName(x.c.teacherId), student: x.c.ms.session.student.name, score: x.s.total! })),
    rejectedDisputes,
    redFlagsConfirmed: flagCases.filter((x) => decision(x) === 'confirmed').length,
    redFlagsRejected: flagCases.filter((x) => decision(x) === 'rejected').length,
  };
}

export function kpis(classes: AdminClass[], cases: RedFlagCase[], range: DateRange, now: number, cfg: Configs): Kpis {
  const inR = classes.filter((c) => inRange(c, range) && classEndMs(c) <= now);
  const scores = inR.map((c) => classScore(c, cfg, { cases }).total).filter((x): x is number => x !== null);
  const reviewed = inR.filter((c) => c.review.submitted && !c.review.byAdmin);
  const quality = reviewed.map((c) => reviewQuality(c, cfg)!);
  const onTime = reviewed.filter(
    (c) => c.review.submitted!.submittedAt - Math.max(classEndMs(c), new Date(c.review.assignedAt).getTime()) <= cfg.monitor.timeliness.reviewWithinHours * 3_600_000,
  ).length;
  const due = inR.filter((c) => c.review.submitted || reviewBucket(c, now, cfg) !== 'on_time').length;
  return {
    avgClassScore: average(scores),
    avgReviewQuality: average(quality.map((q) => q.total)),
    onTimePct: due ? Math.round((onTime / due) * 100) : null,
    openRedFlags: cases.filter((c) => c.status !== 'closed').length,
    provisional: inR.filter((c) => !c.review.submitted).length,
  };
}

/* ---------- Today: "Needs your action" ---------- */

export type ActionKind = 'red_flag' | 'review' | 'urgent_concern' | 'complaint' | 'audit';

export interface ActionItem {
  key: string;
  kind: ActionKind;
  /** The red-flag case, class, issue or audit id. */
  refId: string;
  classId: string;
  title: string;
  detail: string;
  bucket?: ReviewBucket;
  at: number;
}

export const actionRank: Record<ActionKind, number> = { red_flag: 0, review: 1, urgent_concern: 2, complaint: 3, audit: 4 };

/** Every open item, most urgent first: red flags → overdue/missed reviews → urgent concerns → parent complaints → audits. */
export function actionItems(
  data: { classes: AdminClass[]; cases: RedFlagCase[]; audits: AuditQueueItem[]; issues: Issue[]; teachers: Teacher[]; monitors: Monitor[] },
  now: number,
  cfg: Configs,
  labels: { flagKind: (k: RedFlagCase['kind']) => string },
): ActionItem[] {
  const cls = (id: string) => data.classes.find((c) => c.id === id)!;
  const who = (c: AdminClass) => `${data.teachers.find((t) => t.id === c.teacherId)?.name ?? ''} → ${c.ms.session.student.name}`;
  const mon = (id: string) => data.monitors.find((m) => m.id === id)?.name ?? id;
  const out: ActionItem[] = [];
  for (const x of data.cases.filter((c) => c.status === 'open')) {
    const c = cls(x.classId);
    const d = effectiveFlagDecision(c, x, x.flagId);
    out.push({
      key: `rf-${x.id}`,
      kind: 'red_flag',
      refId: x.id,
      classId: c.id,
      title: `${labels.flagKind(x.kind)} · ${who(c)}`,
      detail: d === 'confirmed' ? 'Confirmed by monitor — decide the action' : d === 'rejected' ? 'Rejected by monitor — double-check' : 'Waiting for monitor — you can act now',
      at: new Date(x.detectedAt).getTime(),
    });
  }
  const sev: Record<ReviewBucket, number> = { missed: 0, escalated: 1, overdue: 2, on_time: 3, done: 4 };
  const late = data.classes
    .map((c) => ({ c, b: reviewBucket(c, now, cfg) }))
    .filter((x) => x.b === 'overdue' || x.b === 'escalated' || x.b === 'missed')
    .sort((a, b) => sev[a.b] - sev[b.b] || classEndMs(a.c) - classEndMs(b.c));
  for (const { c, b } of late)
    out.push({
      key: `rv-${c.id}`,
      kind: 'review',
      refId: c.id,
      classId: c.id,
      title: who(c),
      detail: `Assigned to ${mon(c.review.monitorId)}`,
      bucket: b,
      at: classEndMs(c),
    });
  const open = data.issues.filter((i) => i.status !== 'resolved');
  for (const i of open.filter((i) => i.kind === 'teacher_concern' && i.urgent))
    out.push({ key: `is-${i.id}`, kind: 'urgent_concern', refId: i.id, classId: i.classId, title: `Urgent concern from ${i.from}`, detail: i.text, at: new Date(i.createdAt).getTime() });
  for (const i of open.filter((i) => i.kind === 'parent_complaint'))
    out.push({ key: `is-${i.id}`, kind: 'complaint', refId: i.id, classId: i.classId, title: `Parent complaint from ${i.from}`, detail: i.text, at: new Date(i.createdAt).getTime() });
  for (const a of data.audits.filter((a) => a.status === 'pending')) {
    const c = cls(a.classId);
    out.push({ key: `au-${a.id}`, kind: 'audit', refId: a.id, classId: c.id, title: `Audit ${mon(a.monitorId)}'s review · ${who(c)}`, detail: '', at: new Date(a.sampledAt).getTime() });
  }
  return out.sort((a, b) => actionRank[a.kind] - actionRank[b.kind]);
}

export function issueOrder(items: Issue[]): Issue[] {
  const rank = (i: Issue) => (i.status === 'resolved' ? 2 : i.urgent ? 0 : 1);
  return [...items].sort((a, b) => rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt));
}
