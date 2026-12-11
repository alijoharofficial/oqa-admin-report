import type { AttendanceStatus, ComponentId } from '@/lib/report/types';
import type { ReviewScoreResult } from '@/lib/monitor';
import type { MonitorProfile, SubmittedReview } from '@/lib/monitor/types';
import { redFlagKindLabels } from '@/lib/monitor/labels';
import {
  actionItems,
  applyAudit,
  applyRedFlagAction,
  auditDecisions,
  auditQueueOrder,
  canSignOff,
  classEndMs,
  classScore,
  counters,
  currentVersion,
  dayKey,
  digest,
  effectiveFlagDecision,
  exportColumns,
  exportRows,
  issueOrder,
  kpis,
  monitorFlagDecision,
  monitorReviewScores,
  monitorRows,
  monthBlockers,
  monthRows,
  overrideAttendance,
  overridePaid,
  rangeFor,
  reassignReview,
  reviewBucket,
  reviewHoursOpen,
  reviewQuality,
  saveConfigVersion,
  submitAdminReview,
  teacherRows,
  toCsv,
  toXlsx,
  validateConfig,
  versionById,
  type ActionItem,
  type AdminClass,
  type AppConfig,
  type AuditInput,
  type AuditQueueItem,
  type ClassScore,
  type ConfigVersion,
  type Configs,
  type Counters,
  type DateRange,
  type Digest,
  type Issue,
  type IssueStatus,
  type Kpis,
  type Monitor,
  type MonitorFlagDecision,
  type MonitorRow,
  type MonthRow,
  type RangeId,
  type RedFlagActionInput,
  type RedFlagCase,
  type ReviewBucket,
  type StreamEvent,
  type Student,
  type Teacher,
  type TeacherRow,
  type TrailEvent,
} from '@/lib/admin';
import { ADMIN_NAME, createAdminDb, isAdminScenarioId, previousMonth, type AdminDb, type AdminScenarioId } from './adminMocks';

/**
 * Data access for the admin page. Each method maps to one endpoint of the
 * admin API (named in its comment); the mock below runs them against an
 * in-memory database. To connect the real API, implement `AdminApi` with
 * fetches (see `httpAdminApi`) and keep the return shapes.
 *
 * Every action returns the updated item and the recalculated scores, so the
 * page never works out final values itself. Every admin action is written to
 * the class's audit trail (or the admin log for non-class actions).
 */

/* ---------- View models ---------- */

export interface RedFlagRow {
  id: string;
  classId: string;
  detectedAt: string;
  teacher: string;
  teacherId: string;
  student: string;
  kind: RedFlagCase['kind'];
  sources: string[];
  /** The monitor's own decision. */
  monitorDecision: MonitorFlagDecision;
  /** After any admin overturn. */
  decision: MonitorFlagDecision;
  severity: 'low' | 'medium' | 'high';
  status: RedFlagCase['status'];
}

export interface AuditRow {
  id: string;
  classId: string;
  monitorId: string;
  monitor: string;
  teacher: string;
  student: string;
  classDate: string;
  reasons: AuditQueueItem['reasons'];
  status: AuditQueueItem['status'];
  decisions: number;
  sampledAt: string;
}

export interface ReviewRow {
  classId: string;
  teacher: string;
  student: string;
  monitorId: string;
  monitor: string;
  bucket: ReviewBucket;
  hoursOpen: number;
  classEnd: string;
  reassigned: boolean;
}

export interface IssueRow extends Issue {
  teacher: string;
  student: string;
  classDate: string;
}

export interface MonthEndView {
  month: string;
  months: string[];
  rows: MonthRow[];
  blockers: { classId: string; teacher: string; student: string; monitor: string; bucket: ReviewBucket; classEnd: string }[];
  signedOff: { at: string; by: string } | null;
  canSignOff: { ok: boolean; reason?: string };
}

export interface SearchEntry {
  kind: 'teacher' | 'monitor' | 'student' | 'class';
  id: string;
  label: string;
  detail: string;
}

export interface AdminView {
  now: number;
  scenario: AdminScenarioId;
  range: DateRange;
  config: ConfigVersion;
  configs: ConfigVersion[];
  counters: Counters;
  digest: Digest;
  kpis: Kpis;
  actions: ActionItem[];
  redFlags: RedFlagRow[];
  audits: AuditRow[];
  reviews: ReviewRow[];
  provisionalCount: number;
  issues: IssueRow[];
  teachers: TeacherRow[];
  monitors: MonitorRow[];
  monitorList: { id: string; name: string }[];
  monthEnd: MonthEndView;
  search: SearchEntry[];
  log: TrailEvent[];
  /** Scenario hints: what to open on load. */
  focus: AdminDb['focus'];
  auditDraft: AdminDb['auditDraft'];
}

export interface ClassDetail {
  cls: AdminClass;
  teacher: Teacher;
  student: Student;
  monitor: Monitor;
  monitors: { id: string; name: string }[];
  classScore: ClassScore;
  /** Score before the monitor's review (the teacher's provisional score). */
  teacherScore: ClassScore;
  reviewQuality: ReviewScoreResult | null;
  cases: RedFlagCase[];
  auditItem: AuditQueueItem | null;
  bucket: ReviewBucket;
  version: ConfigVersion;
  /** The monitor's profile, for the review form ("Review myself"). */
  adminProfile: MonitorProfile;
}

export interface TeacherDetail {
  teacher: Teacher;
  row: TeacherRow;
  history: { classId: string; date: string; score: number }[];
  parts: Partial<Record<ComponentId, number | null>>;
  recent: { classId: string; date: string; student: string; score: number | null; provisional: boolean; redFlag: boolean }[];
  feedback: { classId: string; date: string; monitor: string; text: string; rating: number | null }[];
}

export interface MonitorDetail {
  monitor: Monitor;
  row: MonitorRow;
  history: { classId: string; date: string; score: number; missed: boolean }[];
  overturned: { classId: string; date: string; label: string; reason: string }[];
  workload: { open: number; overdue: number; doneThisWeek: number };
}

/** Every action's answer: the updated item and the recalculated scores. */
export interface ActionResult<T> {
  item: T;
  scores: { classId?: string; classScore?: number | null; reviewQuality?: number | null };
}

export interface IssueUpdate {
  status?: IssueStatus;
  response?: string;
  /** ISO: log a parent contact. */
  contactParentAt?: string;
}

export interface AdminApi {
  /** Composite of the GET endpoints below, for one render. */
  getView(range: { id: RangeId; custom?: { from: string; to: string } }, month?: string): Promise<AdminView>;
  /** GET /api/admin/classes/:sessionId */
  getClass(id: string): Promise<ClassDetail>;
  /** GET /api/admin/teachers/:id */
  getTeacher(id: string, range: DateRange): Promise<TeacherDetail>;
  /** GET /api/admin/monitors/:id */
  getMonitor(id: string, range: DateRange): Promise<MonitorDetail>;
  /** POST /api/admin/red-flags/:id/action */
  actOnRedFlag(id: string, input: RedFlagActionInput): Promise<ActionResult<RedFlagCase>>;
  /** POST /api/admin/audits/:reviewId */
  submitAudit(id: string, input: AuditInput): Promise<ActionResult<AuditQueueItem>>;
  /** Admin-requested audit of any reviewed class (from the class report). */
  requestAudit(classId: string): Promise<ActionResult<AuditQueueItem>>;
  /** POST /api/admin/reviews/:id/reassign */
  reassignReview(classId: string, monitorId: string): Promise<ActionResult<ReviewRow>>;
  /** POST /api/admin/reviews/:id (admin's own review) */
  submitAdminReview(classId: string, review: SubmittedReview): Promise<ActionResult<ReviewRow>>;
  /** POST /api/admin/concerns/:id/update and /api/admin/complaints/:id/update */
  updateIssue(id: string, update: IssueUpdate): Promise<ActionResult<Issue>>;
  /** POST /api/admin/classes/:id/override */
  overrideClass(classId: string, o: { attendance?: AttendanceStatus; paid?: boolean; reason: string }): Promise<ActionResult<AdminClass>>;
  /** POST /api/admin/teachers/:id/(note|coaching|probation|audit-rate) */
  updateTeacher(id: string, u: { note?: string; coaching?: boolean; probation?: boolean; auditRate?: number | null }): Promise<ActionResult<Teacher>>;
  /** POST /api/admin/monitors/:id/(note|audit-rate|reassign-queue) */
  updateMonitor(id: string, u: { note?: string; auditRate?: number | null; reassignQueueTo?: string }): Promise<ActionResult<Monitor>>;
  /** POST /api/admin/month-end/:month/adjustment */
  addAdjustment(month: string, a: { personId: string; amountPkr: number; reason: string }): Promise<ActionResult<MonthRow>>;
  /** POST /api/admin/month-end/:month/sign-off */
  signOff(month: string): Promise<ActionResult<MonthEndView>>;
  /** GET /api/admin/month-end/:month/export?format= */
  exportMonth(month: string, format: 'csv' | 'xlsx'): Promise<{ filename: string; mime: string; data: string | Uint8Array }>;
  /** POST /api/admin/config (versioned) */
  saveConfig(config: AppConfig, meta: { effectiveFrom: string; note: string }): Promise<ActionResult<ConfigVersion>>;
  /** SSE /api/admin/stream */
  subscribe(fn: (e: StreamEvent) => void): () => void;
  /** Dev only: push a stream event as if the server sent it. */
  simulate?(kind: StreamEvent['type']): Promise<void>;
}

/* ---------- Mock implementation ---------- */

const iso = (ms: number) => new Date(ms).toISOString();
const clone = <T,>(x: T): T => structuredClone(x);

export function createMockAdminApi(scenario: string | undefined, serverNow: number): AdminApi {
  const sc: AdminScenarioId = isAdminScenarioId(scenario) ? scenario : 'normal-day';
  const db = createAdminDb(sc, serverNow);
  const log: TrailEvent[] = [];
  const started = typeof performance !== 'undefined' ? performance.now() : 0;
  const now = () => serverNow + (typeof performance !== 'undefined' ? performance.now() - started : 0);
  const listeners = new Set<(e: StreamEvent) => void>();

  const today = () => dayKey(now());
  const current = () => currentVersion(db.configs, today());
  const cfgNow = (): Configs => ({ scoring: current().config.scoring, monitor: current().config.monitor });
  /** A class is scored with the version it was created under. */
  const cfgFor = (cls: AdminClass): Configs => {
    const v = versionById(db.configs, cls.configVersion).config;
    return { scoring: v.scoring, monitor: v.monitor };
  };
  const teacher = (id: string) => db.teachers.find((t) => t.id === id)!;
  const monitor = (id: string) => db.monitors.find((m) => m.id === id)!;
  const student = (id: string) => db.students.find((s) => s.id === id)!;
  const cls = (id: string) => {
    const c = db.classes.find((x) => x.id === id);
    if (!c) throw new Error(`Class ${id} not found`);
    return c;
  };
  const put = (c: AdminClass) => {
    db.classes[db.classes.findIndex((x) => x.id === c.id)] = c;
  };
  const scoresFor = (c: AdminClass) => ({
    classId: c.id,
    classScore: classScore(c, cfgFor(c), { cases: db.cases }).total,
    reviewQuality: reviewQuality(c, cfgFor(c))?.total ?? null,
  });
  const logAdmin = (field: string, value: string, note?: string) => log.push({ at: iso(now()), role: 'admin', who: ADMIN_NAME, field, value, note });

  const redFlagRow = (x: RedFlagCase): RedFlagRow => {
    const c = cls(x.classId);
    const f = c.ms.redFlags.find((r) => r.id === x.flagId)!;
    return {
      id: x.id,
      classId: c.id,
      detectedAt: x.detectedAt,
      teacher: teacher(c.teacherId).name,
      teacherId: c.teacherId,
      student: c.ms.session.student.name,
      kind: x.kind,
      sources: f.sources,
      monitorDecision: monitorFlagDecision(c, x.flagId),
      decision: effectiveFlagDecision(c, x, x.flagId),
      severity: c.review.submitted?.draft.redFlags[x.flagId]?.severity ?? x.systemSeverity,
      status: x.status,
    };
  };
  const reviewRow = (c: AdminClass): ReviewRow => ({
    classId: c.id,
    teacher: teacher(c.teacherId).name,
    student: c.ms.session.student.name,
    monitorId: c.review.monitorId,
    monitor: monitor(c.review.monitorId).name,
    bucket: reviewBucket(c, now(), cfgNow()),
    hoursOpen: reviewHoursOpen(c, now()),
    classEnd: iso(classEndMs(c)),
    reassigned: c.review.reassignments.length > 0,
  });
  const auditRow = (a: AuditQueueItem): AuditRow => {
    const c = cls(a.classId);
    return {
      id: a.id,
      classId: c.id,
      monitorId: a.monitorId,
      monitor: monitor(a.monitorId).name,
      teacher: teacher(c.teacherId).name,
      student: c.ms.session.student.name,
      classDate: c.ms.session.schedule.startAt,
      reasons: a.reasons,
      status: a.status,
      decisions: c.review.submitted ? auditDecisions(c.ms, c.review.submitted.draft).length : 0,
      sampledAt: a.sampledAt,
    };
  };
  const issueRow = (i: Issue): IssueRow => {
    const c = cls(i.classId);
    return { ...i, teacher: teacher(c.teacherId).name, student: c.ms.session.student.name, classDate: c.ms.session.schedule.startAt };
  };
  const monthEnd = (month: string): MonthEndView => {
    const state = db.months[month] ?? (db.months[month] = { month, signedOff: null, adjustments: [] });
    const t = now();
    return {
      month,
      months: Object.keys(db.months).sort(),
      rows: monthRows({ classes: db.classes, teachers: db.teachers, monitors: db.monitors, cases: db.cases, state }, t, cfgNow()),
      blockers: monthBlockers(db.classes, month, t).map((c) => ({
        classId: c.id,
        teacher: teacher(c.teacherId).name,
        student: c.ms.session.student.name,
        monitor: monitor(c.review.monitorId).name,
        bucket: reviewBucket(c, t, cfgNow()),
        classEnd: iso(classEndMs(c)),
      })),
      signedOff: state.signedOff,
      canSignOff: canSignOff(db.classes, state, t),
    };
  };
  const emit = (e: StreamEvent) => listeners.forEach((fn) => fn(e));

  const api: AdminApi = {
    async getView(r, month) {
      const t = now();
      const cfg = cfgNow();
      const range = rangeFor(r.id, t, r.custom);
      const byStatus = (rows: RedFlagRow[]) => {
        const rank = { open: 0, action_taken: 1, closed: 2 } as const;
        return rows.sort((a, b) => rank[a.status] - rank[b.status] || b.detectedAt.localeCompare(a.detectedAt));
      };
      const late = db.classes.filter((c) => !c.review.submitted);
      return clone({
        now: t,
        scenario: db.scenario,
        range,
        config: current(),
        configs: db.configs,
        counters: counters(db.classes, db.cases, db.audits, db.issues, t, cfg),
        digest: digest(db.classes, db.cases, db.teachers, t, cfg),
        kpis: kpis(db.classes, db.cases, range, t, cfg),
        actions: actionItems(db, t, cfg, { flagKind: (k) => redFlagKindLabels[k] }),
        redFlags: byStatus(db.cases.map(redFlagRow)),
        audits: auditQueueOrder(db.audits).map(auditRow),
        reviews: late.map(reviewRow).sort((a, b) => b.hoursOpen - a.hoursOpen),
        provisionalCount: late.length,
        issues: issueOrder(db.issues).map(issueRow),
        teachers: teacherRows(db.classes, db.teachers, db.cases, range, cfg).sort((a, b) => (a.average ?? 9) - (b.average ?? 9)),
        monitors: monitorRows(db.classes, db.monitors, range, t, cfg).sort((a, b) => (a.average ?? 9) - (b.average ?? 9)),
        monitorList: db.monitors.map((m) => ({ id: m.id, name: m.name })),
        monthEnd: monthEnd(month ?? previousMonth(t)),
        search: [
          ...db.teachers.map((x): SearchEntry => ({ kind: 'teacher', id: x.id, label: x.name, detail: 'Teacher' })),
          ...db.monitors.map((x): SearchEntry => ({ kind: 'monitor', id: x.id, label: x.name, detail: 'Monitor' })),
          ...db.students.map((x): SearchEntry => ({ kind: 'student', id: x.id, label: x.name, detail: x.level })),
          ...[...db.classes].reverse().map((c): SearchEntry => ({
            kind: 'class',
            id: c.id,
            label: c.id,
            detail: `${teacher(c.teacherId).name} → ${c.ms.session.student.name} · ${c.ms.session.schedule.startAt.slice(0, 10)}`,
          })),
        ],
        log,
        focus: db.focus,
        auditDraft: db.auditDraft,
      });
    },

    async getClass(id) {
      const c = cls(id);
      const cfg = cfgFor(c);
      const m = monitor(c.review.monitorId);
      return clone({
        cls: c,
        teacher: teacher(c.teacherId),
        student: student(c.studentId),
        monitor: m,
        monitors: db.monitors.map((x) => ({ id: x.id, name: x.name })),
        classScore: classScore(c, cfg, { cases: db.cases }),
        teacherScore: classScore({ ...c, review: { ...c.review, submitted: null }, audit: null }, cfg, { redFlagConfirmed: false }),
        reviewQuality: reviewQuality(c, cfg),
        cases: db.cases.filter((x) => x.classId === id),
        auditItem: db.audits.find((a) => a.classId === id) ?? null,
        bucket: reviewBucket(c, now(), cfgNow()),
        version: versionById(db.configs, c.configVersion),
        adminProfile: { name: ADMIN_NAME, timezone: 'Asia/Karachi', recentReviews: [] },
      });
    },

    async getTeacher(id, range) {
      const t = teacher(id);
      const cfg = cfgNow();
      const mine = db.classes.filter((c) => c.teacherId === id).sort((a, b) => classEndMs(a) - classEndMs(b));
      const scored = mine.map((c) => ({ c, s: classScore(c, cfgFor(c), { cases: db.cases }) }));
      const parts: Partial<Record<ComponentId, number | null>> = {};
      for (const pid of ['punctuality', 'teaching', 'curriculum', 'conduct', 'report'] as ComponentId[]) {
        const xs = scored.flatMap((x) => x.s.result.components.filter((k) => k.id === pid).map((k) => k.score));
        parts[pid] = xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null;
      }
      return clone({
        teacher: t,
        row: teacherRows(db.classes, db.teachers, db.cases, range, cfg).find((r) => r.id === id)!,
        history: scored.filter((x) => x.s.total !== null).map((x) => ({ classId: x.c.id, date: x.c.ms.session.schedule.startAt, score: x.s.total! })),
        parts,
        recent: [...scored].reverse().slice(0, 10).map((x) => ({
          classId: x.c.id,
          date: x.c.ms.session.schedule.startAt,
          student: x.c.ms.session.student.name,
          score: x.s.total,
          provisional: x.s.provisional,
          redFlag: x.s.redFlagConfirmed,
        })),
        feedback: [...mine]
          .reverse()
          .filter((c) => c.review.submitted?.draft.feedback.trim())
          .slice(0, 8)
          .map((c) => {
            const vals = Object.values(c.review.submitted!.draft.ratings) as number[];
            return {
              classId: c.id,
              date: c.ms.session.schedule.startAt,
              monitor: monitor(c.review.monitorId).name,
              text: c.review.submitted!.draft.feedback,
              rating: vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null,
            };
          }),
      });
    },

    async getMonitor(id, range) {
      const m = monitor(id);
      const t = now();
      const cfg = cfgNow();
      const scores = monitorReviewScores(db.classes, id, t, cfg);
      const overturned: MonitorDetail['overturned'] = [];
      for (const c of db.classes) {
        if (c.review.monitorId !== id || !c.audit || !c.review.submitted) continue;
        for (const d of auditDecisions(c.ms, c.review.submitted.draft)) {
          const a = c.audit.input.decisions[d.key];
          if (a && !a.agree) overturned.push({ classId: c.id, date: c.ms.session.schedule.startAt, label: d.label, reason: a.reason ?? '' });
        }
        if (c.audit.result.ratingsOff)
          overturned.push({ classId: c.id, date: c.ms.session.schedule.startAt, label: `${c.audit.result.ratingsOff} rating${c.audit.result.ratingsOff > 1 ? 's' : ''} 2+ points off`, reason: '' });
      }
      const open = db.classes.filter((c) => c.review.monitorId === id && !c.review.submitted);
      return clone({
        monitor: m,
        row: monitorRows(db.classes, db.monitors, range, t, cfg).find((r) => r.id === id)!,
        history: scores
          .map((s) => ({ ...s, date: cls(s.classId).ms.session.schedule.startAt }))
          .sort((a, b) => a.date.localeCompare(b.date)),
        overturned: overturned.sort((a, b) => b.date.localeCompare(a.date)),
        workload: {
          open: open.length,
          overdue: open.filter((c) => reviewBucket(c, t, cfg) !== 'on_time').length,
          doneThisWeek: db.classes.filter((c) => c.review.monitorId === id && c.review.submitted && t - c.review.submitted.submittedAt < 7 * 864e5).length,
        },
      });
    },

    async actOnRedFlag(id, input) {
      const x = db.cases.find((c) => c.id === id);
      if (!x) throw new Error('Red flag not found');
      const c = cls(x.classId);
      const out = applyRedFlagAction(x, c, input, now(), ADMIN_NAME, cfgFor(c));
      db.cases[db.cases.indexOf(x)] = out.case;
      put(out.cls);
      return clone({ item: out.case, scores: scoresFor(out.cls) });
    },

    async submitAudit(id, input) {
      const a = db.audits.find((x) => x.id === id);
      if (!a) throw new Error('Audit not found');
      const c = cls(a.classId);
      const next = applyAudit(c, input, now(), ADMIN_NAME, cfgFor(c));
      put(next);
      // A red flag the monitor rejected and admin confirmed is reopened for action.
      for (const f of next.ms.redFlags) {
        const k = db.cases.find((cs) => cs.classId === c.id && cs.flagId === f.id);
        const d = input.decisions[`flag:${f.id}`];
        if (k && d && !d.agree) {
          k.adminDecision = d.correct === 'confirm' ? 'confirmed' : 'rejected';
          if (k.adminDecision === 'confirmed' && k.status === 'closed') k.status = 'open';
        }
      }
      a.status = 'done';
      const m = monitor(a.monitorId);
      if (next.audit!.result.overturned || next.audit!.result.redFlagError) m.overturnedBefore = true;
      return clone({ item: a, scores: scoresFor(next) });
    },

    async requestAudit(classId) {
      const c = cls(classId);
      if (!c.review.submitted) throw new Error('This class has no review to audit yet.');
      let a = db.audits.find((x) => x.classId === classId);
      if (!a) {
        a = { id: `rv-${classId}`, classId, monitorId: c.review.monitorId, reasons: ['admin_request'], status: 'pending', sampledAt: iso(now()) };
        db.audits.push(a);
      } else a.status = 'pending';
      put({ ...c, trail: [...c.trail, { at: iso(now()), role: 'admin', who: ADMIN_NAME, field: 'Audit', value: 'Requested by admin' }] });
      return clone({ item: a, scores: scoresFor(c) });
    },

    async reassignReview(classId, to) {
      const c = reassignReview(cls(classId), to, now(), ADMIN_NAME, (id) => monitor(id).name);
      put(c);
      return clone({ item: reviewRow(c), scores: scoresFor(c) });
    },

    async submitAdminReview(classId, review) {
      const c = submitAdminReview(cls(classId), review, ADMIN_NAME);
      put(c);
      return clone({ item: reviewRow(c), scores: scoresFor(c) });
    },

    async updateIssue(id, u) {
      const i = db.issues.find((x) => x.id === id);
      if (!i) throw new Error('Not found');
      const at = iso(now());
      if (u.status) i.status = u.status;
      if (u.response !== undefined) i.response = u.response;
      if (u.contactParentAt) i.parentContactLog = [...i.parentContactLog, u.contactParentAt];
      i.updatedAt = at;
      const c = cls(i.classId);
      put({
        ...c,
        trail: [
          ...c.trail,
          {
            at,
            role: 'admin',
            who: ADMIN_NAME,
            field: i.kind === 'parent_complaint' ? 'Parent complaint' : 'Teacher concern',
            value: [u.status ? `Status: ${u.status.replace('_', ' ')}` : '', u.contactParentAt ? 'Parent contacted' : ''].filter(Boolean).join(' · ') || 'Response updated',
            note: u.response || undefined,
          },
        ],
      });
      return clone({ item: i, scores: scoresFor(cls(i.classId)) });
    },

    async overrideClass(classId, o) {
      let c = cls(classId);
      if (o.attendance) c = overrideAttendance(c, o.attendance, o.reason, now(), ADMIN_NAME);
      if (o.paid !== undefined) c = overridePaid(c, o.paid, o.reason, now(), ADMIN_NAME);
      put(c);
      return clone({ item: c, scores: scoresFor(c) });
    },

    async updateTeacher(id, u) {
      const t = teacher(id);
      if (u.note?.trim()) {
        t.notes = [...t.notes, { text: u.note.trim(), by: ADMIN_NAME, at: iso(now()) }];
        logAdmin(`Teacher ${t.name}`, 'Note added', u.note);
      }
      if (u.coaching !== undefined) {
        t.coaching = u.coaching;
        logAdmin(`Teacher ${t.name}`, u.coaching ? 'Flagged for coaching' : 'Coaching flag removed');
      }
      if (u.probation !== undefined) {
        t.probation = u.probation;
        t.auditRate = u.probation ? Math.max(t.auditRate ?? 0, 0.3) : null;
        logAdmin(`Teacher ${t.name}`, u.probation ? 'Put on probation (more reviews)' : 'Probation ended');
      }
      if (u.auditRate !== undefined) {
        t.auditRate = u.auditRate;
        logAdmin(`Teacher ${t.name}`, `Audit rate ${u.auditRate === null ? 'reset' : `set to ${Math.round(u.auditRate * 100)}%`}`);
      }
      return clone({ item: t, scores: {} });
    },

    async updateMonitor(id, u) {
      const m = monitor(id);
      if (u.note?.trim()) {
        m.notes = [...m.notes, { text: u.note.trim(), by: ADMIN_NAME, at: iso(now()) }];
        logAdmin(`Monitor ${m.name}`, 'Note added', u.note);
      }
      if (u.auditRate !== undefined) {
        m.auditRate = u.auditRate;
        logAdmin(`Monitor ${m.name}`, `Audit rate ${u.auditRate === null ? 'reset' : `set to ${Math.round(u.auditRate * 100)}%`}`);
      }
      if (u.reassignQueueTo) {
        const open = db.classes.filter((c) => c.review.monitorId === id && !c.review.submitted);
        for (const c of open) put(reassignReview(c, u.reassignQueueTo, now(), ADMIN_NAME, (x) => monitor(x).name));
        logAdmin(`Monitor ${m.name}`, `Queue of ${open.length} reassigned to ${monitor(u.reassignQueueTo).name}`);
      }
      return clone({ item: m, scores: {} });
    },

    async addAdjustment(month, a) {
      if (!a.reason.trim()) throw new Error('A reason is required');
      if (!Number.isFinite(a.amountPkr) || a.amountPkr === 0) throw new Error('Enter an amount');
      const state = db.months[month]!;
      if (state.signedOff) throw new Error('This month is signed off');
      state.adjustments.push({ ...a, reason: a.reason.trim(), by: ADMIN_NAME, at: iso(now()) });
      const row = monthEnd(month).rows.find((r) => r.personId === a.personId)!;
      logAdmin(`Month-end ${month}`, `Adjustment ${a.amountPkr > 0 ? '+' : ''}${a.amountPkr} PKR for ${row.name}`, a.reason);
      return clone({ item: row, scores: {} });
    },

    async signOff(month) {
      const state = db.months[month]!;
      const check = canSignOff(db.classes, state, now());
      if (!check.ok) throw new Error(check.reason);
      state.signedOff = { at: iso(now()), by: ADMIN_NAME };
      logAdmin(`Month-end ${month}`, 'Signed off and locked');
      return clone({ item: monthEnd(month), scores: {} });
    },

    async exportMonth(month, format) {
      const rows = monthEnd(month).rows;
      if (format === 'csv') return { filename: `payroll-${month}.csv`, mime: 'text/csv', data: toCsv(rows) };
      return {
        filename: `payroll-${month}.xlsx`,
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        data: toXlsx(`Payroll ${month}`, [[...exportColumns], ...exportRows(rows)]),
      };
    },

    async saveConfig(config, meta) {
      const errors = validateConfig(config);
      if (errors.length) throw new Error(errors[0]!.message);
      db.configs = saveConfigVersion(db.configs, config, { ...meta, createdAt: iso(now()), createdBy: ADMIN_NAME });
      const v = db.configs[db.configs.length - 1]!;
      logAdmin('Settings', `Version ${v.version} saved, effective ${v.effectiveFrom}`, meta.note);
      return clone({ item: v, scores: {} });
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    async simulate(kind) {
      const t = now();
      if (kind === 'red_flag') {
        const c = [...db.classes].reverse().find((x) => !x.ms.redFlags.length && x.ms.session.autoAttendance === 'held' && !x.review.submitted) ?? db.classes[0]!;
        const f = { id: `rf-${c.id}`, kind: 'contact_seeking' as const, at: 21.5, sources: ['chat' as const], excerpt: '“…add me on Instagram, my username is…” [removed]' };
        c.ms.redFlags = [f];
        const x: RedFlagCase = { id: `case-${c.id}`, classId: c.id, flagId: f.id, kind: f.kind, detectedAt: iso(t), systemSeverity: 'high', status: 'open', adminDecision: null, actions: [], parentContacted: null, parentContactedAt: null, adminNote: '', updatedAt: null };
        db.cases.push(x);
        c.trail.push({ at: iso(t), role: 'system', who: 'Class system', field: 'Red flag detected', value: redFlagKindLabels[f.kind] });
        emit({ type: 'red_flag', caseId: x.id });
      } else if (kind === 'escalation') {
        const c = db.classes.find((x) => !x.review.submitted) ?? db.classes[0]!;
        // Pretend the monitor has had it 13 hrs.
        c.review = { ...c.review, submitted: null, assignedAt: iso(t - 13 * 3_600_000) };
        if (classEndMs(c) > t - 13 * 3_600_000) {
          const shift = classEndMs(c) - (t - 13 * 3_600_000);
          c.ms.session = { ...c.ms.session, schedule: { ...c.ms.session.schedule, startAt: iso(new Date(c.ms.session.schedule.startAt).getTime() - shift) } };
        }
        emit({ type: 'escalation', classId: c.id });
      } else {
        const c = db.classes[db.classes.length - 1]!;
        const i: Issue = { id: `is-${db.issues.length + 10}`, kind: 'teacher_concern', classId: c.id, from: teacher(c.teacherId).name, category: 'safeguarding', text: 'Student said someone at home is hurting them.', urgent: true, status: 'open', createdAt: iso(t), response: '', parentContactLog: [], updatedAt: null };
        db.issues.push(i);
        emit({ type: 'urgent_concern', issueId: i.id });
      }
    },
  };
  return api;
}

/**
 * Shape of the real client: swap `createMockAdminApi` for this once the
 * endpoints exist. Only a few methods are sketched; the rest follow the same
 * pattern.
 */
export function httpAdminApi(base = '/api/admin'): Pick<AdminApi, 'getClass' | 'actOnRedFlag' | 'subscribe'> {
  const json = async <T,>(r: Response): Promise<T> => {
    if (!r.ok) throw new Error((await r.text()) || r.statusText);
    return r.json() as Promise<T>;
  };
  return {
    getClass: async (id) => json(await fetch(`${base}/classes/${encodeURIComponent(id)}`)),
    actOnRedFlag: async (id, input) =>
      json(await fetch(`${base}/red-flags/${encodeURIComponent(id)}/action`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) })),
    subscribe(fn) {
      const es = new EventSource(`${base}/stream`);
      es.onmessage = (m) => fn(JSON.parse(m.data) as StreamEvent);
      return () => es.close();
    },
  };
}

/** First load on the server. The browser rebuilds the same mock from `serverNow`. */
export async function getAdminPage(opts: { scenario?: string } = {}): Promise<{ view: AdminView; serverNow: number; scenario: AdminScenarioId }> {
  const serverNow = Date.now();
  const api = createMockAdminApi(opts.scenario, serverNow);
  const view = await api.getView({ id: 'week' });
  return { view, serverNow, scenario: view.scenario };
}

export type { AdminScenarioId };
