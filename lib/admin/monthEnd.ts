import { monthlyAverage } from '@/lib/report/score';
import type { MonthEntry } from '@/lib/report/types';
import { round2 } from '@/lib/report/derive';
import { classEndMs, classScore, monitorReviewScores, average, type Configs } from './scores';
import type { AdminClass, Adjustment, Monitor, MonthState, RedFlagCase, Teacher } from './types';

/**
 * Month-end: monthly averages, salary deduction tiers, leave deductions,
 * manual adjustments and the sign-off blockers. Tiers and leave rules come
 * from monitorConfig (shared by teachers and monitors).
 */

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export function classesInMonth(classes: AdminClass[], month: string): AdminClass[] {
  return classes.filter((c) => monthOf(c.ms.session.schedule.startAt) === month);
}

/** One deduction from the tier the average falls in: below 4 → 500 … below 2.5 → 2,000. 4.00 or above → none. */
export function salaryDeduction(avg: number | null, cfg: Configs): number {
  if (avg === null) return 0;
  const a = round2(avg);
  for (const t of [...cfg.monitor.salaryDeductionTiers].sort((x, y) => x.below - y.below)) if (a < t.below) return t.deductionPkr;
  return 0;
}

export function tierLabel(avg: number | null, cfg: Configs): string {
  if (avg === null) return 'No classes';
  const d = salaryDeduction(avg, cfg);
  if (!d) return `${cfg.monitor.salaryDeductionTiers.reduce((m, t) => Math.max(m, t.below), 0).toFixed(2)} or above`;
  const tier = [...cfg.monitor.salaryDeductionTiers].sort((x, y) => x.below - y.below).find((t) => round2(avg) < t.below)!;
  return `Below ${tier.below}`;
}

/** 3–5 leave days: 500 PKR per day beyond 2. More than 5: also reassign the teacher's students. */
export function leaveDeduction(days: number, cfg: Configs): { deductionPkr: number; reassign: boolean } {
  const l = cfg.monitor.leave;
  return { deductionPkr: Math.max(0, days - l.freeDays) * l.perDayPkr, reassign: days > l.reassignAfterDays };
}

export interface MonthRow {
  personId: string;
  role: 'teacher' | 'monitor';
  name: string;
  classes: number;
  average: number | null;
  tierDeduction: number;
  leaveDays: number;
  leaveDeduction: number;
  adjustments: Adjustment[];
  adjustmentTotal: number;
  totalDeduction: number;
  studentsToReassign: string[];
  /** Classes (teacher) or reviews (monitor) without a final review. */
  open: number;
}

export function teacherMonthAverage(classes: AdminClass[], cfg: Configs, cases: RedFlagCase[]): number | null {
  const entries: MonthEntry[] = [];
  for (const cls of classes) {
    const s = classScore(cls, cfg, { cases });
    if (s.total === null) continue;
    entries.push({ date: cls.ms.session.schedule.startAt.slice(0, 10), score: s.total, kind: s.result.mode === 'held' ? 'held' : 'no_class' });
  }
  return monthlyAverage(entries, cfg.scoring);
}

export function monthRows(
  input: { classes: AdminClass[]; teachers: Teacher[]; monitors: Monitor[]; cases: RedFlagCase[]; state: MonthState },
  now: number,
  cfg: Configs,
): MonthRow[] {
  const inMonth = classesInMonth(input.classes, input.state.month);
  const adj = (id: string) => input.state.adjustments.filter((a) => a.personId === id);
  const row = (base: Omit<MonthRow, 'tierDeduction' | 'leaveDeduction' | 'adjustments' | 'adjustmentTotal' | 'totalDeduction' | 'studentsToReassign'>, students: string[]): MonthRow => {
    const tierDeduction = salaryDeduction(base.average, cfg);
    const leave = leaveDeduction(base.leaveDays, cfg);
    const adjustments = adj(base.personId);
    const adjustmentTotal = adjustments.reduce((s, a) => s + a.amountPkr, 0);
    return {
      ...base,
      tierDeduction,
      leaveDeduction: leave.deductionPkr,
      adjustments,
      adjustmentTotal,
      totalDeduction: Math.max(0, tierDeduction + leave.deductionPkr + adjustmentTotal),
      studentsToReassign: leave.reassign ? students : [],
    };
  };
  const teacherRows = input.teachers.map((t) => {
    const mine = inMonth.filter((c) => c.teacherId === t.id);
    return row(
      {
        personId: t.id,
        role: 'teacher',
        name: t.name,
        classes: mine.length,
        average: teacherMonthAverage(mine, cfg, input.cases),
        leaveDays: t.leaveDays,
        open: mine.filter((c) => !c.review.submitted).length,
      },
      t.students,
    );
  });
  const monitorRows = input.monitors.map((m) => {
    const scores = monitorReviewScores(inMonth, m.id, now, cfg);
    return row(
      {
        personId: m.id,
        role: 'monitor',
        name: m.name,
        classes: scores.length,
        average: average(scores.map((s) => s.score)),
        leaveDays: m.leaveDays,
        open: inMonth.filter((c) => !c.review.submitted && c.review.monitorId === m.id).length,
      },
      [],
    );
  });
  return [...teacherRows, ...monitorRows];
}

/** Classes in the month without a final review. Payroll can't be signed off while any remain. */
export function monthBlockers(classes: AdminClass[], month: string, now: number): AdminClass[] {
  return classesInMonth(classes, month)
    .filter((c) => !c.review.submitted && classEndMs(c) <= now)
    .sort((a, b) => classEndMs(a) - classEndMs(b));
}

export function canSignOff(classes: AdminClass[], state: MonthState, now: number): { ok: boolean; reason?: string } {
  if (state.signedOff) return { ok: false, reason: 'This month is already signed off.' };
  const n = monthBlockers(classes, state.month, now).length;
  if (n) return { ok: false, reason: `${n} class${n === 1 ? '' : 'es'} still ${n === 1 ? 'has' : 'have'} open reviews — payroll can't be signed off.` };
  return { ok: true };
}

/* ---------- Export ---------- */

export const exportColumns = [
  'Role',
  'Name',
  'Classes / reviews',
  'Monthly average',
  'Tier deduction (PKR)',
  'Leave days',
  'Leave deduction (PKR)',
  'Adjustments (PKR)',
  'Total deduction (PKR)',
  'Students to reassign',
] as const;

export function exportRows(rows: MonthRow[]): (string | number)[][] {
  return rows.map((r) => [
    r.role === 'teacher' ? 'Teacher' : 'Monitor',
    r.name,
    r.classes,
    r.average === null ? '' : r.average.toFixed(2),
    r.tierDeduction,
    r.leaveDays,
    r.leaveDeduction,
    r.adjustmentTotal,
    r.totalDeduction,
    r.studentsToReassign.join('; '),
  ]);
}

export function toCsv(rows: MonthRow[]): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [exportColumns as readonly string[], ...exportRows(rows)].map((r) => r.map(esc).join(',')).join('\n') + '\n';
}

