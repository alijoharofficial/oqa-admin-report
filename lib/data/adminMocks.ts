import { buildScenario } from '@/lib/data/mockSessions';
import { attendanceLabels, signalLabels } from '@/lib/report/labels';
import type { Disputes, Edits, NetworkSample, Session, SignalId, Span } from '@/lib/report/types';
import { emptyDraft, ratingIds, redFlagKindLabels, teacherProvisionalScore } from '@/lib/monitor';
import type {
  HistoryEntry,
  LiveAlert,
  MonitorSession,
  NegativeSign,
  PastReview,
  RedFlag,
  RedFlagKind,
  ReviewDraft,
  SubmittedReview,
} from '@/lib/monitor/types';
import {
  auditReasons,
  classEndMs,
  dayKey,
  initialVersions,
  type AdminClass,
  type AuditInput,
  type AuditQueueItem,
  type ConfigVersion,
  type Issue,
  type Monitor,
  type MonthState,
  type RedFlagCase,
  type Student,
  type Teacher,
  type TrailEvent,
  teacherMonthAverage,
  auditDecisions,
} from '@/lib/admin';
import { applyAudit } from '@/lib/admin/actions';

/**
 * Deterministic mock data for the admin page: 12 teachers, 4 monitors,
 * ~120 classes over the last 30 days, plus the dev scenarios. Everything is
 * anchored to `now`, so the server render and the browser build the same data.
 */

export const adminScenarioIds = [
  'normal-day',
  'red-flag-open',
  'audit-overturn',
  'overdue',
  'complaints',
  'month-end-blocked',
  'month-end-ready',
] as const;
export type AdminScenarioId = (typeof adminScenarioIds)[number];

export const adminScenarioLabels: Record<AdminScenarioId, string> = {
  'normal-day': 'Normal day',
  'red-flag-open': 'Red flag open',
  'audit-overturn': 'Audit with overturns',
  overdue: 'Overdue reviews',
  complaints: 'Concern + complaint',
  'month-end-blocked': 'Month-end blocked',
  'month-end-ready': 'Month-end ready',
};

export function isAdminScenarioId(v: unknown): v is AdminScenarioId {
  return typeof v === 'string' && (adminScenarioIds as readonly string[]).includes(v);
}

export const ADMIN_NAME = 'Admin';
const MIN = 60_000;
const HOUR = 60 * MIN;
const TZ = 'Asia/Karachi';

/* ---------- Seeded random ---------- */

function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p: number) => next() < p,
    pick: <T,>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)]!,
  };
}

/* ---------- People ---------- */

/** quality 1 = excellent. Spread so the month-end tiers are all used. */
const teacherSeeds = [
  { id: 't-01', name: 'Ustadha Maryam', q: 0.97, leave: 0 },
  { id: 't-02', name: 'Ustadh Imran', q: 0.9, leave: 1 },
  { id: 't-03', name: 'Ustadha Hira', q: 0.85, leave: 2 },
  { id: 't-04', name: 'Ustadh Farhan', q: 0.72, leave: 3 },
  { id: 't-05', name: 'Ustadha Sana', q: 0.65, leave: 0 },
  { id: 't-06', name: 'Ustadh Kashif', q: 0.55, leave: 4 },
  { id: 't-07', name: 'Ustadha Amina', q: 0.47, leave: 1 },
  { id: 't-08', name: 'Ustadh Bilal', q: 0.38, leave: 6 },
  { id: 't-09', name: 'Ustadha Rabia', q: 0.3, leave: 0 },
  { id: 't-10', name: 'Ustadh Hamza', q: 0.2, leave: 2 },
  { id: 't-11', name: 'Ustadha Khadija', q: 0.12, leave: 5 },
  { id: 't-12', name: 'Ustadh Zubair', q: 0.05, leave: 0 },
] as const;

const monitorSeeds = [
  { id: 'm-01', name: 'Sara', q: 0.97, leave: 0 },
  { id: 'm-02', name: 'Ayesha', q: 0.75, leave: 2 },
  { id: 'm-03', name: 'Daniyal', q: 0.5, leave: 3 },
  { id: 'm-04', name: 'Usman', q: 0.2, leave: 6 },
] as const;

const studentNames = [
  'Zainab K.', 'Ibrahim T.', 'Bilal R.', 'Duhaa A.', 'Hamza S.', 'Aisha M.', 'Yusuf K.', 'Noor F.', 'Musa J.', 'Safiya L.',
  'Adam P.', 'Maryam D.', 'Omar H.', 'Fatima Z.', 'Isa B.', 'Layla N.', 'Zayd C.', 'Hana W.', 'Ali G.', 'Sumayyah V.',
  'Idris O.', 'Ruqayyah E.', 'Nuh I.', 'Khalid U.', 'Amna Y.', 'Talha Q.', 'Sakina R.', 'Harun D.', 'Asiya M.', 'Yahya T.',
];
const levels = ['Level 1 · Foundation', 'Level 2 · Foundation', 'Level 2 · Quran reading', 'Level 3 · Quran reading'];

/* ---------- Database ---------- */

export interface AdminDb {
  now: number;
  scenario: AdminScenarioId;
  teachers: Teacher[];
  monitors: Monitor[];
  students: Student[];
  classes: AdminClass[];
  cases: RedFlagCase[];
  audits: AuditQueueItem[];
  issues: Issue[];
  months: Record<string, MonthState>;
  configs: ConfigVersion[];
  /** Scenario-only: an audit already in progress, to open on load. */
  auditDraft: { auditId: string; input: AuditInput } | null;
  /** Scenario-only: the tab and item to open on load. */
  focus: { tab: string; item?: string } | null;
}

const flagExcerpts: Record<RedFlagKind, string> = {
  contact_seeking: '“…send me your WhatsApp number, we can do extra classes outside the academy…” [number removed]',
  inappropriate_language: '“…[word removed], why can’t you remember this…”',
  payment_request: '“…tell your father to pay me directly next month, it will be cheaper…”',
  harassment: '“…you are so stupid, everyone must laugh at you…”',
  harsh_language: '“…stop wasting my time, you never practise…”',
  outside_invitation: '“…come to my house on Sunday, I will teach you there…”',
};

const iso = (ms: number) => new Date(ms).toISOString();

interface Built {
  cls: AdminClass;
  endedAgo: number;
  q: number;
}

function buildSession(id: string, teacher: Teacher, student: Student, endMs: number, q: number, r: ReturnType<typeof rng>, kind: 'held' | 'noshow' | 'absent'): Session {
  const base = buildScenario('held', new Date(endMs)).session;
  const start = endMs - 30 * MIN;
  const bad = 1 - q;
  const join = kind === 'absent' ? 12 : r.chance(0.15 + bad * 0.8) ? r.int(1, Math.round(2 + bad * 8)) : r.chance(0.5) ? -6 : -r.int(1, 4);
  const leave = 30;
  const teacherSpan: Span[] = r.chance(bad * 0.25) ? [{ from: join, to: 14 }, { from: 16, to: leave }] : [{ from: join, to: leave }];
  const poorDrops = r.chance(bad * 0.5) ? 3 : 0;
  const net: NetworkSample[] = poorDrops
    ? [
        { from: join, to: 8, quality: 'good' },
        { from: 8, to: 9, quality: 'poor' },
        { from: 9, to: 16, quality: 'good' },
        { from: 16, to: 17, quality: 'poor' },
        { from: 17, to: 24, quality: 'fair' },
        { from: 24, to: 25, quality: 'poor' },
        { from: 25, to: leave, quality: 'good' },
      ]
    : [{ from: join, to: leave, quality: 'good' }];

  if (kind === 'noshow') {
    const waited = r.chance(0.2 + bad * 0.4) ? r.int(8, 13) : r.int(16, 22);
    return {
      ...base,
      id,
      teacher: { ...base.teacher, name: teacher.name },
      student: { name: student.name, level: student.level },
      schedule: { ...base.schedule, startAt: iso(start) },
      connections: { teacher: [{ from: -r.int(1, 6), to: waited }], student: [] },
      network: { teacher: [{ from: -6, to: waited, quality: 'good' }], student: [] },
      speakingPct: 0,
      silences: [],
      slowReplies: [],
      noise: [],
      tabLeaves: [],
      tiredSigns: [],
      bookShownMin: 0,
      autoAttendance: 'student_noshow',
      paidReason: waited >= 15 ? `Waited ${waited} min for the student, so the class is paid.` : `Left after ${waited} min, so the class isn't paid.`,
      deadlineAt: iso(endMs + 120 * MIN),
      status: 'submitted',
    };
  }

  const silences = Array.from({ length: r.int(bad > 0.5 ? 1 : 0, Math.round(bad * 3.5)) }, () => ({ at: r.int(4, 26), minutes: bad > 0.6 ? r.int(5, 8) : r.int(4, 5) }));
  const noiseMin = r.chance(bad * 0.9) ? (bad > 0.6 ? r.int(6, 13) : r.int(3, 6)) : 0;
  const skipAddon = bad > 0.5 && r.chance(0.45);
  return {
    ...base,
    id,
    teacher: { ...base.teacher, name: teacher.name },
    student: { name: student.name, level: student.level },
    schedule: { ...base.schedule, startAt: iso(start) },
    connections: { teacher: teacherSpan, student: [{ from: r.chance(0.8) ? 0 : r.int(1, 4), to: 30 }] },
    network: { teacher: net, student: [{ from: 0, to: 30, quality: r.chance(0.85) ? 'good' : 'fair' }] },
    speakingPct: q > 0.6 ? r.int(30, 55) : q > 0.35 ? r.int(18, 40) : r.int(10, 22),
    silences,
    slowReplies: Array.from({ length: r.int(0, Math.round(1 + bad * 5)) }, () => ({ at: r.int(2, 28) })).sort((a, b) => a.at - b.at),
    noise: noiseMin ? [{ from: 12, to: 12 + noiseMin }] : [],
    tabLeaves: Array.from({ length: r.int(0, Math.round(bad * 4)) }, () => ({ at: r.int(2, 28) })).sort((a, b) => a.at - b.at),
    tiredSigns: r.chance(bad * 0.7) ? (bad > 0.8 ? [{ at: r.int(8, 15) }, { at: r.int(18, 26) }] : [{ at: r.int(10, 25) }]) : [],
    bookShownMin: q > 0.5 ? r.int(20, 28) : q > 0.3 ? r.int(12, 22) : r.int(6, 14),
    addonBook: skipAddon ? { ...base.addonBook, taughtSystem: false, log: null } : base.addonBook,
    autoAttendance: 'held',
    revisionsThisMonth: r.int(0, 5),
    deadlineAt: iso(endMs + 120 * MIN),
    status: r.chance(bad * 0.5) ? 'auto_submitted' : 'submitted',
  };
}

function teacherInput(s: Session, q: number, r: ReturnType<typeof rng>): { edits: Edits; disputes: Disputes; session: Session } {
  const edits: Edits = {};
  const disputes: Disputes = {};
  let session = s;
  if (s.autoAttendance === 'held' && r.chance(0.16)) {
    // System picked the wrong lesson (or the teacher says so).
    session = {
      ...s,
      mainBook: { ...s.mainBook, system: { unit: 4, from: 13, to: 16, stoppedAt: 15 }, log: { unit: 4, from: 13, to: 16 } },
    };
    edits.main = { unit: 3, from: 11, to: 12, unitReason: 'revision', rangeReason: 'revision' };
  }
  const disputable: SignalId[] = [];
  if (s.noise.length) disputable.push('noise');
  if (s.silences.some((x) => x.minutes > 3)) disputable.push('silences');
  if (s.tabLeaves.length > 1) disputable.push('tab_leaves');
  for (const id of disputable) if (r.chance(0.25 + (1 - q) * 0.2)) disputes[id] = { reason: r.pick(['Student was reciting a long passage', "Noise was from the student's side", 'Opened the portal book in a new tab']) };
  return { edits, disputes, session };
}

function monitorDraft(ms: MonitorSession, monitorQ: number, teacherQ: number, r: ReturnType<typeof rng>): ReviewDraft {
  const d = emptyDraft();
  const held = ms.session.autoAttendance === 'held';
  if (ms.teacherReport.edits.attendance) d.attendance = { verdict: 'approve' };
  if (ms.teacherReport.edits.main) d.lessons.main = r.chance(0.6) ? { verdict: 'approve' } : { verdict: 'reject', reason: 'recording_shows_otherwise' };
  for (const id of Object.keys(ms.teacherReport.disputes) as SignalId[])
    d.disputes[id] = r.chance(0.5) ? { verdict: 'approve' } : { verdict: 'reject', reason: 'recording_shows_otherwise' };
  if (held) {
    const sameAll = monitorQ < 0.4;
    const base = Math.max(1, Math.min(5, Math.round(1.5 + teacherQ * 3.5)));
    for (const id of ratingIds) d.ratings[id] = sameAll ? 4 : Math.max(1, Math.min(5, base + r.int(-1, 1)));
    if (teacherQ < 0.4 && r.chance(0.7)) d.negativeSigns[r.pick(['impatient', 'distracted', 'phone', 'too_strict'] as NegativeSign[])] = { at: r.int(5, 25) };
    if (teacherQ < 0.2 && r.chance(0.6)) d.negativeSigns.personal_talk = { at: r.int(5, 25) };
    if (r.chance(0.08) && ms.session.tabLeaves.length) d.falseDetections = ['tab_leaves'];
  } else {
    d.attendanceCheck = { verdict: 'correct' };
  }
  const low = Object.values(d.ratings).some((v) => (v ?? 5) <= 2);
  const rejected = Object.values(d.disputes).some((x) => x?.verdict === 'reject') || d.lessons.main?.verdict === 'reject';
  if (low || rejected || Object.keys(d.negativeSigns).length) d.feedback = 'Please keep the student engaged and follow the lesson plan. Check your setup before class.';
  return d;
}

function history(cls: AdminClass[], cur: AdminClass): HistoryEntry[] {
  return cls
    .filter((c) => c.teacherId === cur.teacherId && c.studentId === cur.studentId && classEndMs(c) < classEndMs(cur))
    .slice(-10)
    .reverse()
    .map((c) => {
      const s = teacherProvisionalScore(c.ms.session, c.ms.teacherReport);
      const ratings = Object.values(c.review.submitted?.draft.ratings ?? {}) as number[];
      return {
        date: c.ms.session.schedule.startAt,
        status: s.attendance,
        classScore: s.total,
        monitorRating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 2) / 2 : null,
      };
    });
}

/** Moves a class so it ended `endedAgo` minutes before now (scenario set-up). */
function retime(b: Built, endedAgo: number, now: number) {
  const shift = (b.endedAgo - endedAgo) * MIN;
  const move = (v: string | null) => (v ? iso(new Date(v).getTime() + shift) : v);
  const ms = b.cls.ms;
  ms.session = { ...ms.session, schedule: { ...ms.session.schedule, startAt: move(ms.session.schedule.startAt)! }, deadlineAt: move(ms.session.deadlineAt)! };
  ms.teacherReport = { ...ms.teacherReport, submittedAt: move(ms.teacherReport.submittedAt) };
  ms.liveAlerts = ms.liveAlerts.map((a) => ({ ...a, raisedAt: move(a.raisedAt)! }));
  b.cls.review = { ...b.cls.review, assignedAt: move(b.cls.review.assignedAt)! };
  b.endedAgo = endedAgo;
  void now;
}

/** System → teacher → monitor events for the audit trail. */
function baseTrail(cls: AdminClass, teacherName: string, monitorName: (id: string) => string): TrailEvent[] {
  const s = cls.ms.session;
  const end = iso(classEndMs(cls));
  const out: TrailEvent[] = [
    { at: end, role: 'system', who: 'Class system', field: 'Attendance', value: attendanceLabels[s.autoAttendance] },
    { at: end, role: 'system', who: 'Class system', field: 'Main book lesson', value: `Unit ${s.mainBook.system.unit}, pages ${s.mainBook.system.from}–${s.mainBook.system.to}` },
  ];
  for (const f of cls.ms.redFlags) out.push({ at: iso(new Date(s.schedule.startAt).getTime() + f.at * MIN), role: 'system', who: 'Class system', field: 'Red flag detected', value: redFlagKindLabels[f.kind] });
  const tr = cls.ms.teacherReport;
  const tAt = tr.submittedAt ?? end;
  const e = tr.edits;
  if (e.attendance) out.push({ at: tAt, role: 'teacher', who: teacherName, field: 'Attendance', value: attendanceLabels[e.attendance.value] });
  if (e.main) out.push({ at: tAt, role: 'teacher', who: teacherName, field: 'Main book lesson', value: `Unit ${e.main.unit ?? s.mainBook.system.unit}, pages ${e.main.from ?? '–'}–${e.main.to ?? '–'}`, note: e.main.unitReason ? 'Revision of an earlier lesson' : undefined });
  for (const [id, d] of Object.entries(tr.disputes) as [SignalId, { reason: string }][]) out.push({ at: tAt, role: 'teacher', who: teacherName, field: `Dispute: ${signalLabels[id]}`, value: 'Disputed', note: d.reason });
  out.push({ at: tAt, role: 'teacher', who: teacherName, field: 'Report', value: tr.status === 'auto_submitted' ? 'Auto-submitted after the deadline' : 'Submitted' });
  const sub = cls.review.submitted;
  if (sub) {
    const who = monitorName(cls.review.monitorId);
    const mAt = iso(sub.submittedAt);
    const d = sub.draft;
    for (const f of cls.ms.redFlags) {
      const v = d.redFlags[f.id];
      if (v?.verdict) out.push({ at: iso(v.decidedAt ?? sub.submittedAt), role: 'monitor', who, field: `Red flag: ${redFlagKindLabels[f.kind]}`, value: v.verdict === 'confirm' ? `Confirmed · ${v.severity ?? ''}` : 'Rejected' });
    }
    if (d.attendance.verdict) out.push({ at: mAt, role: 'monitor', who, field: 'Attendance', value: d.attendance.verdict === 'approve' ? 'Change approved' : 'Change rejected' });
    if (d.lessons.main?.verdict) out.push({ at: mAt, role: 'monitor', who, field: 'Main book lesson', value: d.lessons.main.verdict === 'approve' ? 'Change approved' : 'Change rejected' });
    for (const [id, v] of Object.entries(d.disputes) as [SignalId, { verdict?: string }][]) if (v?.verdict) out.push({ at: mAt, role: 'monitor', who, field: `Dispute: ${signalLabels[id]}`, value: v.verdict === 'approve' ? 'Accepted' : 'Rejected' });
    for (const k of Object.keys(d.negativeSigns)) out.push({ at: mAt, role: 'monitor', who, field: 'Negative sign', value: k.replace('_', ' ') });
    const vals = Object.values(d.ratings) as number[];
    if (vals.length) out.push({ at: mAt, role: 'monitor', who, field: 'Ratings', value: `Average ${(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)}` });
    out.push({ at: mAt, role: 'monitor', who, field: 'Review', value: 'Submitted' });
  }
  return out;
}

export function createAdminDb(scenario: AdminScenarioId, now: number): AdminDb {
  const r = rng(`oqa-admin-${scenario === 'month-end-ready' ? 'ready' : 'base'}`);
  const students: Student[] = studentNames.map((name, i) => ({ id: `s-${String(i + 1).padStart(2, '0')}`, name, level: levels[i % levels.length]!, parent: `Parent of ${name.split(' ')[0]}` }));
  const teachers: Teacher[] = teacherSeeds.map((t, i) => ({
    id: t.id,
    name: t.name,
    timezone: TZ,
    leaveDays: t.leave,
    students: [students[i * 2 + (i % 2)]!.id, students[(i * 2 + 1) % 30]!.id, ...(i % 3 === 0 ? [students[(i + 24) % 30]!.id] : [])],
    probation: i === 9,
    coaching: i === 11,
    auditRate: i === 9 ? 0.3 : null,
    notes: i === 11 ? [{ text: 'Coaching plan agreed: weekly check-in on lesson planning.', by: ADMIN_NAME, at: iso(now - 9 * 24 * HOUR) }] : [],
  }));
  const monitors: Monitor[] = monitorSeeds.map((m) => ({
    id: m.id,
    name: m.name,
    timezone: TZ,
    leaveDays: m.leave,
    overturnedBefore: m.q < 0.6,
    auditRate: null,
    recentReviews: Array.from({ length: 20 }, (_, i): PastReview => ({
      allRatingsSame: m.q < 0.4 ? i % 9 !== 4 : i % 4 === 0,
      teacherChangesTotal: i % 3 === 0 ? 1 : 0,
      teacherChangesApproved: i % 3 === 0 && (m.q < 0.6 || i !== 0) ? 1 : 0,
    })),
    notes: [],
  }));
  const teacherQ = Object.fromEntries(teacherSeeds.map((t) => [t.id, t.q as number]));
  const monitorQ = Object.fromEntries(monitorSeeds.map((m) => [m.id, m.q as number]));
  const mName = (id: string) => monitors.find((m) => m.id === id)?.name ?? id;

  /*
   * About 120 classes from the start of last month to now (so month-end
   * always has a full month): 2–4 a day, ending 1, 3.3, 7 and 11.7 hrs into
   * each 24-hr block back from now.
   */
  const built: Built[] = [];
  const offsets = [55, 200, 420, 700];
  const lastMonth = previousMonth(now);
  const days = Math.ceil((now - Date.parse(`${lastMonth}-01T00:00:00+05:00`)) / (24 * HOUR));
  const perDay = Math.max(2, Math.min(4, Math.round(120 / days)));
  let n = 0;
  for (let day = 0; day < days; day++) {
    for (let k = 0; k < perDay; k++) {
      n++;
      const id = `c-${2000 + n}`;
      const teacher = teachers[(day * perDay + k) % 12]!;
      const student = students.find((s) => s.id === teacher.students[(day + k) % teacher.students.length])!;
      const endedAgo = day * 1440 + offsets[k]!;
      const endMs = now - endedAgo * MIN;
      const q = teacherQ[teacher.id]!;
      const kind = r.chance(0.08) ? 'noshow' : r.chance((1 - q) * 0.05) ? 'absent' : 'held';
      const s0 = buildSession(id, teacher, student, endMs, q, r, kind);
      const { edits, disputes, session } = teacherInput(s0, q, r);
      const monitorId = monitorSeeds[(day + k * 3) % 4]!.id;
      const alerts: LiveAlert[] = [];
      const join = Math.min(...session.connections.teacher.map((x) => x.from));
      if (join > 3) alerts.push({ kind: 'teacher_not_joined', raisedAt: iso(endMs - 30 * MIN + 3 * MIN), reason: `Teacher joined ${join} min late` });
      const ms: MonitorSession = {
        id,
        session,
        teacherReport: { edits, disputes, status: session.status === 'auto_submitted' ? 'auto_submitted' : 'submitted', submittedAt: iso(endMs + r.int(10, session.status === 'auto_submitted' ? 130 : 100) * MIN) },
        classState: 'ended',
        reviewTypes: [Object.keys(edits).length || Object.keys(disputes).length ? 'teacher_changes' : 'sample'],
        redFlags: [],
        liveAlerts: alerts,
        history: [],
        submitted: null,
        audit: null,
      };
      built.push({
        endedAgo,
        q,
        cls: {
          id,
          teacherId: teacher.id,
          studentId: student.id,
          ms,
          review: { monitorId, assignedAt: iso(endMs), submitted: null, reassignments: [], byAdmin: false },
          audit: null,
          overrides: {},
          configVersion: 1,
          trail: [],
        },
      });
    }
  }

  /* Historical red flags (closed), so teacher tables have some. */
  const cases: RedFlagCase[] = [];
  const addFlag = (b: Built, kind: RedFlagKind, at: number, monitorVerdict: 'confirm' | 'reject' | null) => {
    const f: RedFlag = { id: `rf-${b.cls.id}`, kind, at, sources: kind === 'contact_seeking' ? ['chat', 'speech'] : [r.pick(['chat', 'speech'] as const)], excerpt: flagExcerpts[kind] };
    b.cls.ms.redFlags = [f];
    b.cls.ms.reviewTypes = ['red_flag', ...b.cls.ms.reviewTypes];
    cases.push({
      id: `case-${b.cls.id}`,
      classId: b.cls.id,
      flagId: f.id,
      kind,
      detectedAt: iso(new Date(b.cls.ms.session.schedule.startAt).getTime() + at * MIN),
      systemSeverity: kind === 'contact_seeking' || kind === 'harassment' || kind === 'outside_invitation' ? 'high' : 'medium',
      status: 'open',
      adminDecision: null,
      actions: [],
      parentContacted: null,
      parentContactedAt: null,
      adminNote: '',
      updatedAt: null,
    });
    return monitorVerdict;
  };
  const flagVerdicts = new Map<string, 'confirm' | 'reject' | null>();
  // Last month: two confirmed flags for the weakest teacher, one false alarm for another.
  const lastMonthHeld = (teacherId: string) =>
    built.filter((b) => b.cls.teacherId === teacherId && b.cls.ms.session.schedule.startAt.slice(0, 7) === lastMonth && b.cls.ms.session.autoAttendance === 'held');
  const histFlags: [Built | undefined, RedFlagKind, 'confirm' | 'reject'][] = [
    [lastMonthHeld('t-12')[0], 'harsh_language', 'confirm'],
    [lastMonthHeld('t-12')[2], 'contact_seeking', 'confirm'],
    [lastMonthHeld('t-08')[1], 'payment_request', 'reject'],
  ];
  for (const [b, kind, v] of histFlags) if (b) flagVerdicts.set(b.cls.id, addFlag(b, kind, 11.5, v));

  /* Scenario: red flags waiting for admin. */
  if (scenario === 'red-flag-open') {
    const recent = built.filter((b) => b.endedAgo > 200 && b.endedAgo < 1600 && b.cls.ms.session.autoAttendance === 'held');
    const a = recent[0]!;
    const b = recent[1]!;
    flagVerdicts.set(a.cls.id, addFlag(a, 'contact_seeking', 12 + 40 / 60, 'confirm'));
    flagVerdicts.set(b.cls.id, addFlag(b, 'outside_invitation', 19.25, 'reject'));
  }

  /* Monitor reviews. Recent classes stay open per scenario; older ones are reviewed (some late, a few missed and reassigned). */
  const forceOpen = new Map<string, number>(); // classId → hours since class end
  if (scenario === 'overdue') {
    // 3 overdue (4–12 hrs), 1 escalated (12–24 hrs), 1 missed (24+ hrs).
    const pool = built.filter((b) => b.endedAgo > 600 && b.endedAgo < 6000 && !b.cls.ms.redFlags.length && b.cls.ms.session.autoAttendance === 'held');
    [4.6, 6.5, 9.2, 15, 27].forEach((h, i) => {
      const b = pool[i]!;
      retime(b, h * 60, now);
      forceOpen.set(b.cls.id, h);
    });
  }
  const prevMonth = lastMonth;
  const blockers = new Set<string>();
  if (scenario === 'month-end-blocked') {
    const prev = built.filter((b) => b.cls.ms.session.schedule.startAt.slice(0, 7) === prevMonth && !b.cls.ms.redFlags.length);
    for (const b of prev.slice(-2)) blockers.add(b.cls.id);
  }

  for (const b of built) {
    const cls = b.cls;
    const mq = monitorQ[cls.review.monitorId]!;
    const endMs = classEndMs(cls);
    const hoursSinceEnd = b.endedAgo / 60;
    if (forceOpen.has(cls.id) || blockers.has(cls.id)) continue;
    // Typical delay before a review: good monitors within ~2 hrs, weak ones up to a day.
    let delayH = mq > 0.9 ? 0.4 + r.next() * 1.6 : mq > 0.7 ? 1 + r.next() * 4.5 : mq > 0.4 ? 2.5 + r.next() * 12 : 4 + r.next() * 19;
    // Recent classes are still within their window (never overdue unless a scenario says so).
    if (hoursSinceEnd < 4.2) {
      if (delayH > hoursSinceEnd - 0.1 || cls.ms.redFlags.length) {
        if (hoursSinceEnd > 2 || mq < 0.9) continue; // still open, on time
      }
      delayH = Math.min(delayH, hoursSinceEnd - 0.2);
    } else if (hoursSinceEnd < 30) delayH = Math.min(delayH, 3.8);
    // Weak monitor sometimes misses (>24 hrs): reassigned to Sara, who reviews it.
    const missed = hoursSinceEnd > 30 && mq < 0.3 && r.chance(0.3);
    let monitorId = cls.review.monitorId;
    if (missed) {
      const at = endMs + 25 * HOUR;
      cls.review = { ...cls.review, monitorId: 'm-01', assignedAt: iso(at), reassignments: [{ from: monitorId, to: 'm-01', at: iso(at), by: ADMIN_NAME }] };
      monitorId = 'm-01';
      delayH = 25 + 0.5 + r.next();
    }
    const submittedAt = endMs + delayH * HOUR;
    const draft = monitorDraft(cls.ms, monitorQ[monitorId]!, b.q, r);
    const verdict = flagVerdicts.get(cls.id);
    for (const f of cls.ms.redFlags) {
      if (verdict === 'confirm') draft.redFlags[f.id] = { verdict: 'confirm', severity: 'high', action: 'escalate', decidedAt: endMs + 35 * MIN };
      else if (verdict === 'reject') draft.redFlags[f.id] = { verdict: 'reject', decidedAt: endMs + 40 * MIN };
      if (verdict === 'confirm') draft.adminNote = 'Teacher asked for the student’s number in chat and repeated it aloud. Please contact the parent.';
    }
    const fast = mq < 0.3 && r.chance(0.3);
    const lastPlayed = submittedAt - (fast ? 1 : r.int(3, 25)) * MIN;
    const joinedLive = cls.ms.liveAlerts.length ? new Date(cls.ms.liveAlerts[0]!.raisedAt).getTime() + (mq > 0.9 ? 1 : mq > 0.6 ? 4 : r.chance(0.5) ? 9 : 2) * MIN : null;
    const watchedTo = Math.min(30, 8 + r.int(0, 22));
    const sub: SubmittedReview = {
      draft,
      observation: {
        watched: [{ from: 0, to: watchedTo }],
        liveJoinedAt: joinedLive,
        liveMinutes: joinedLive ? Math.max(0, 30 - (joinedLive - (endMs - 30 * MIN)) / MIN) : 0,
        lastPlayedAt: lastPlayed,
      },
      submittedAt,
    };
    cls.review = { ...cls.review, submitted: sub };
  }

  /* Month-end-ready: make sure the lowest tiers are used (confirmed red flags score 1). */
  if (scenario === 'month-end-ready') {
    const cfg0 = { scoring: initialVersions(iso(now))[0]!.config.scoring, monitor: initialVersions(iso(now))[0]!.config.monitor };
    const lowest = [
      { id: 't-12', below: 2.5 },
      { id: 't-11', below: 3 },
    ];
    for (const t of lowest) {
      for (const b of lastMonthHeld(t.id)) {
        const mine = built.filter((x) => x.cls.teacherId === t.id && x.cls.ms.session.schedule.startAt.slice(0, 7) === lastMonth).map((x) => x.cls);
        const avg = teacherMonthAverage(mine, cfg0, cases);
        if (avg === null || avg < t.below - 0.05) break;
        if (b.cls.ms.redFlags.length || !b.cls.review.submitted) continue;
        flagVerdicts.set(b.cls.id, addFlag(b, 'harsh_language', 9, 'confirm'));
        const f = b.cls.ms.redFlags[0]!;
        b.cls.review.submitted.draft.redFlags[f.id] = { verdict: 'confirm', severity: 'medium', action: 'warning', decidedAt: classEndMs(b.cls) + 30 * MIN };
        b.cls.review.submitted.draft.adminNote = 'Raised voice and called the student names.';
      }
    }
  }

  /* History for the evidence tab, then the audit trail. */
  const classes = built.map((b) => b.cls);
  for (const c of classes) c.ms.history = history(classes, c);
  for (const c of classes) c.trail = baseTrail(c, teachers.find((t) => t.id === c.teacherId)!.name, mName);

  /* Close historical red flags; keep the scenario's open. */
  const cfg = { scoring: initialVersions(iso(now))[0]!.config.scoring, monitor: initialVersions(iso(now))[0]!.config.monitor };
  for (const c of cases) {
    const cls = classes.find((x) => x.id === c.classId)!;
    const hist = now - classEndMs(cls) > 3 * 24 * HOUR;
    if (!hist) continue;
    const confirmed = flagVerdicts.get(cls.id) === 'confirm';
    c.status = 'closed';
    c.actions = confirmed ? ['warning', 'call_parent'] : ['no_action'];
    c.parentContacted = confirmed ? 'yes' : 'not_needed';
    c.parentContactedAt = confirmed ? iso(classEndMs(cls) + 5 * HOUR) : null;
    c.adminNote = confirmed ? 'Warning issued. Parent informed and reassured.' : 'Checked the recording: the system misheard. False alarm.';
    c.updatedAt = iso(classEndMs(cls) + 6 * HOUR);
    cls.trail.push({ at: c.updatedAt, role: 'admin', who: ADMIN_NAME, field: 'Red flag action', value: confirmed ? 'Warning to teacher, Call parent · closed' : 'No action (false alarm) · closed', note: c.adminNote });
  }

  /* Audit queue: sample submitted reviews. Older ones are done (weak monitors get overturned). */
  const audits: AuditQueueItem[] = [];
  let auditDraft: AdminDb['auditDraft'] = null;
  for (const c of classes) {
    const sub = c.review.submitted;
    if (!sub) continue;
    const reasons = auditReasons(c, monitors.find((m) => m.id === c.review.monitorId)!, teachers.find((t) => t.id === c.teacherId)!, cfg);
    if (!reasons.length) continue;
    const ageH = (now - sub.submittedAt) / HOUR;
    const pending = ageH < 72 || (scenario === 'red-flag-open' && reasons.includes('red_flag') && ageH < 72);
    const item: AuditQueueItem = { id: `rv-${c.id}`, classId: c.id, monitorId: c.review.monitorId, reasons, status: pending ? 'pending' : 'done', sampledAt: iso(sub.submittedAt + 10 * MIN) };
    audits.push(item);
    if (!pending) {
      const mq = monitorQ[c.review.monitorId]!;
      const input: AuditInput = { decisions: {}, ratings: { ...sub.draft.ratings }, missedRedFlag: false, note: '' };
      const keys = [...Object.keys(sub.draft.disputes).map((k) => `dispute:${k}`), ...(sub.draft.lessons.main ? ['lesson:main'] : [])];
      for (const k of keys) input.decisions[k] = { agree: true };
      for (const f of c.ms.redFlags) if (sub.draft.redFlags[f.id]?.verdict) input.decisions[`flag:${f.id}`] = { agree: true };
      for (const id of sub.draft.falseDetections) input.decisions[`false:${id}`] = { agree: true };
      for (const k of Object.keys(sub.draft.negativeSigns)) input.decisions[`neg:${k}`] = { agree: true };
      if (sub.draft.attendanceCheck.verdict) input.decisions.check = { agree: true };
      if (mq < 0.6 && keys.length && r.chance(0.7)) {
        const k = keys[0]!;
        const cur = k.startsWith('dispute:') ? sub.draft.disputes[k.split(':')[1] as SignalId]?.verdict : sub.draft.lessons.main?.verdict;
        input.decisions[k] = { agree: false, correct: cur === 'approve' ? 'reject' : 'approve', reason: 'Recording shows otherwise' };
      }
      if (mq < 0.6 && sub.draft.ratings.tajweed && r.chance(0.6)) input.ratings.tajweed = Math.max(1, sub.draft.ratings.tajweed - 2);
      const idx = classes.indexOf(c);
      classes[idx] = applyAudit(c, input, sub.submittedAt + 30 * HOUR, ADMIN_NAME, cfg);
    }
  }

  /* Scenario: an audit where one decision (an accepted dispute) and one rating get overturned. */
  if (scenario === 'audit-overturn') {
    const deducting = (c: AdminClass): SignalId | null =>
      c.ms.session.noise.some((n) => n.to - n.from >= 3) ? 'noise' : c.ms.session.silences.some((x) => x.minutes > 3) ? 'silences' : null;
    const t =
      classes.find((c) => c.review.submitted && !c.ms.redFlags.length && c.ms.session.autoAttendance === 'held' && deducting(c) && (now - classEndMs(c)) / HOUR < 72) ??
      classes.find((c) => c.review.submitted && !c.ms.redFlags.length && deducting(c))!;
    const sig = deducting(t)!;
    const sub = t.review.submitted!;
    t.ms.teacherReport = { ...t.ms.teacherReport, disputes: { ...t.ms.teacherReport.disputes, [sig]: { reason: sig === 'noise' ? "Noise was from the student's side" : 'Student was reciting a long passage' } } };
    sub.draft.disputes = { ...sub.draft.disputes, [sig]: { verdict: 'approve' } };
    sub.draft.ratings = { tajweed: 5, corrects: 4, explains: 4, patience: 5, lesson_plan: 4 };
    t.audit = null;
    t.trail = baseTrail(t, teachers.find((x) => x.id === t.teacherId)!.name, mName);
    let item = audits.find((a) => a.classId === t.id);
    if (!item) {
      item = { id: `rv-${t.id}`, classId: t.id, monitorId: t.review.monitorId, reasons: ['random'], status: 'pending', sampledAt: iso(sub.submittedAt + 10 * MIN) };
      audits.push(item);
    }
    item.status = 'pending';
    const decisions: AuditInput['decisions'] = {};
    for (const d of auditDecisions(t.ms, sub.draft)) decisions[d.key] = { agree: true };
    decisions[`dispute:${sig}`] = { agree: false, correct: 'reject', reason: sig === 'noise' ? 'Noise is clearly on the teacher’s side in the recording' : 'Teacher was silent; the student was not reciting' };
    auditDraft = { auditId: item.id, input: { decisions, ratings: { tajweed: 3, corrects: 4, explains: 4, patience: 5, lesson_plan: 4 }, missedRedFlag: false, note: '' } };
  }

  // Keep the pending queue short ("a few").
  const pendingAudits = audits.filter((a) => a.status === 'pending');
  const keep = new Set(pendingAudits.filter((a) => a.reasons.includes('red_flag') || a.id === auditDraft?.auditId).map((a) => a.id));
  for (const a of pendingAudits) if (keep.size < 4) keep.add(a.id);
  for (const a of pendingAudits) if (!keep.has(a.id)) audits.splice(audits.indexOf(a), 1);

  /* Concerns and complaints. */
  const issues: Issue[] = [];
  const ref = (agoH: number) => classes.find((c) => (now - classEndMs(c)) / HOUR > agoH && c.ms.session.autoAttendance === 'held')!;
  issues.push({
    id: 'is-01', kind: 'teacher_concern', classId: ref(200).id, from: teachers.find((t) => t.id === ref(200).teacherId)!.name, category: 'technical',
    text: 'The book viewer froze twice during class.', urgent: false, status: 'resolved', createdAt: iso(now - 210 * HOUR),
    response: 'Fixed in the latest viewer update.', parentContactLog: [], updatedAt: iso(now - 190 * HOUR),
  });
  issues.push({
    id: 'is-02', kind: 'parent_complaint', classId: ref(320).id, from: students.find((s) => s.id === ref(320).studentId)!.parent, category: 'schedule',
    text: 'Class started late twice this week.', urgent: false, status: 'resolved', createdAt: iso(now - 330 * HOUR),
    response: 'Spoke to the teacher; punctuality is being tracked.', parentContactLog: [iso(now - 320 * HOUR)], updatedAt: iso(now - 320 * HOUR),
  });
  if (scenario !== 'normal-day' && scenario !== 'month-end-ready') {
    const c = ref(30);
    issues.push({
      id: 'is-03', kind: 'teacher_concern', classId: c.id, from: teachers.find((t) => t.id === c.teacherId)!.name, category: 'wrong_schedule',
      text: 'Student was moved to my slot but the lesson plan is for a different level.', urgent: false, status: 'in_progress', createdAt: iso(now - 26 * HOUR),
      response: '', parentContactLog: [], updatedAt: null,
    });
  }
  if (scenario === 'complaints') {
    const c1 = ref(5);
    const c2 = ref(20);
    issues.push({
      id: 'is-04', kind: 'teacher_concern', classId: c1.id, from: teachers.find((t) => t.id === c1.teacherId)!.name, category: 'safeguarding',
      text: 'An adult I did not know came on camera and asked the student personal questions. The student looked upset.', urgent: true, status: 'open',
      createdAt: iso(now - 4.5 * HOUR), response: '', parentContactLog: [], updatedAt: null,
    });
    issues.push({
      id: 'is-05', kind: 'parent_complaint', classId: c2.id, from: students.find((s) => s.id === c2.studentId)!.parent, category: 'teaching_quality',
      text: 'My son says the teacher was on the phone for most of the class and did not correct his mistakes.', urgent: false, status: 'open',
      createdAt: iso(now - 9 * HOUR), response: '', parentContactLog: [], updatedAt: null,
    });
  }

  const months: Record<string, MonthState> = {
    [prevMonth]: { month: prevMonth, signedOff: null, adjustments: [] },
    [dayKey(now, TZ).slice(0, 7)]: { month: dayKey(now, TZ).slice(0, 7), signedOff: null, adjustments: [] },
  };

  const focus: AdminDb['focus'] =
    scenario === 'red-flag-open'
      ? { tab: 'red-flags' }
      : scenario === 'audit-overturn'
        ? { tab: 'audits', item: auditDraft?.auditId }
        : scenario === 'overdue'
          ? { tab: 'reviews' }
          : scenario === 'complaints'
            ? { tab: 'concerns' }
            : scenario.startsWith('month-end')
              ? { tab: 'month-end' }
              : null;

  return { now, scenario, teachers, monitors, students, classes, cases, audits, issues, months, configs: initialVersions(iso(now - 40 * 24 * HOUR)), auditDraft, focus };
}

export function previousMonth(now: number): string {
  const d = new Date(`${dayKey(now, TZ).slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}
