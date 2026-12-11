import type { Concern, Disputes, Edits, MonthEntry, Session } from '@/lib/report/types';

export const scenarioIds = [
  'held',
  'held-wrong-lesson',
  'student-noshow',
  'student-declined',
  'student-tech',
  'submitted',
] as const;
export type ScenarioId = (typeof scenarioIds)[number];

export const scenarioLabels: Record<ScenarioId, string> = {
  held: 'Held (2 min late, noise, silence)',
  'held-wrong-lesson': 'Held, wrong lesson picked',
  'student-noshow': "Student didn't join",
  'student-declined': 'Student declined',
  'student-tech': "Cut short (student's internet)",
  submitted: 'Already submitted',
};

export interface MockScenario {
  session: Session;
  /** What the teacher already sent, for read-only states. */
  saved: { edits: Edits; disputes: Disputes; concerns: Concern[] };
  /** Minutes left before the deadline at "now" (negative = passed). */
  minutesLeft: number;
}

const TEACHER_TZ = 'Asia/Karachi';

/** 3:00 PM teacher time today. Karachi is UTC+5 all year. */
function todayAt3pm(now: Date): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: TEACHER_TZ }).format(now);
  return `${day}T10:00:00.000Z`;
}

function month(now: Date): MonthEntry[] {
  const scores = [4.5, 4.2, 4.6, 4.1, 4.55, 4.3, 4.0, 4.45, 4.35];
  const base = new Date(now);
  return scores.map((score, i) => {
    const d = new Date(base);
    d.setUTCDate(Math.max(1, base.getUTCDate() - (scores.length - i)));
    return { date: d.toISOString().slice(0, 10), score, kind: 'held' as const };
  });
}

function baseSession(now: Date): Session {
  const startAt = todayAt3pm(now);
  const deadline = new Date(new Date(startAt).getTime() + (30 + 120) * 60_000).toISOString();
  return {
    id: 'demo',
    student: { name: 'Duhaa A.', level: 'Level 1 · Foundation' },
    teacher: { name: 'Ustadha Maryam', timezone: TEACHER_TZ },
    schedule: { startAt, durationMin: 30, studentTimezone: 'America/New_York' },
    connections: { teacher: [{ from: 2, to: 30 }], student: [{ from: 0.5, to: 30 }] },
    network: {
      teacher: [{ from: 2, to: 30, quality: 'good' }],
      student: [
        { from: 0.5, to: 12, quality: 'good' },
        { from: 12, to: 15, quality: 'fair' },
        { from: 15, to: 30, quality: 'good' },
      ],
    },
    speakingPct: 42,
    silences: [{ at: 14, minutes: 4 }],
    slowReplies: [{ at: 6 }, { at: 21 }],
    noise: [{ from: 18, to: 23 }],
    tabLeaves: [{ at: 9 }],
    tiredSigns: [],
    cameraOn: false,
    bookShownMin: 24,
    mainBook: {
      kind: 'foundation',
      system: { unit: 3, from: 9, to: 12, stoppedAt: 11 },
      log: { unit: 3, from: 9, to: 12 },
      progress: { current: 3, total: 19, daysBehind: 0 },
    },
    addonBook: {
      kind: 'fundamentals',
      system: { unit: 1, from: 1, to: 3, stoppedAt: 3 },
      log: { unit: 1, from: 1, to: 3 },
      progress: { current: 1, total: 16, daysBehind: 0 },
      scheduledToday: true,
      taughtSystem: true,
    },
    autoAttendance: 'held',
    revisionsThisMonth: 1,
    month: month(now),
    paid: true,
    paidReason: 'The class was held, so it is paid.',
    deadlineAt: deadline,
    status: 'draft',
  };
}

const empty = { edits: {}, disputes: {}, concerns: [] };

export function buildScenario(id: ScenarioId, now: Date = new Date()): MockScenario {
  const s = baseSession(now);
  switch (id) {
    case 'held':
      return { session: s, saved: empty, minutesLeft: 102 };

    case 'held-wrong-lesson':
      return {
        session: {
          ...s,
          id: 'demo-wrong-lesson',
          student: { name: 'Bilal R.', level: 'Level 2 · Foundation' },
          connections: { teacher: [{ from: -6, to: 30 }], student: [{ from: 0, to: 30 }] },
          network: {
            teacher: [
              { from: -6, to: 8, quality: 'good' },
              { from: 8, to: 9, quality: 'poor' },
              { from: 9, to: 16, quality: 'good' },
              { from: 16, to: 17, quality: 'poor' },
              { from: 17, to: 24, quality: 'fair' },
              { from: 24, to: 25, quality: 'poor' },
              { from: 25, to: 30, quality: 'good' },
            ],
            student: [{ from: 0, to: 30, quality: 'good' }],
          },
          speakingPct: 38,
          silences: [],
          slowReplies: [{ at: 5 }, { at: 12 }, { at: 19 }],
          noise: [],
          tabLeaves: [{ at: 4 }, { at: 22 }],
          bookShownMin: 27,
          mainBook: {
            kind: 'foundation',
            system: { unit: 4, from: 13, to: 16, stoppedAt: 15 },
            log: { unit: 3, from: 11, to: 12 },
            progress: { current: 4, total: 19, daysBehind: 6 },
          },
          addonBook: {
            kind: 'arabic',
            system: { unit: 2, from: 4, to: 6, stoppedAt: 6 },
            log: { unit: 2, from: 4, to: 6 },
            progress: { current: 2, total: 10, daysBehind: 0 },
            scheduledToday: true,
            taughtSystem: true,
          },
        },
        saved: empty,
        minutesLeft: 25,
      };

    case 'student-noshow':
      return {
        session: {
          ...s,
          id: 'demo-noshow',
          student: { name: 'Hamza S.', level: 'Level 1 · Foundation' },
          connections: { teacher: [{ from: -6, to: 18 }], student: [] },
          network: { teacher: [{ from: -6, to: 18, quality: 'good' }], student: [] },
          speakingPct: 0,
          silences: [],
          slowReplies: [],
          noise: [],
          tabLeaves: [],
          bookShownMin: 0,
          autoAttendance: 'student_noshow',
          paidReason: 'You waited 18 min for the student, so the class is paid.',
        },
        saved: empty,
        minutesLeft: 80,
      };

    case 'student-declined':
      return {
        session: {
          ...s,
          id: 'demo-declined',
          student: { name: 'Aisha M.', level: 'Level 1 · Foundation' },
          connections: { teacher: [{ from: -3, to: 9 }], student: [{ from: 2, to: 5 }] },
          network: {
            teacher: [{ from: -3, to: 9, quality: 'good' }],
            student: [{ from: 2, to: 5, quality: 'good' }],
          },
          speakingPct: 60,
          silences: [],
          slowReplies: [],
          noise: [],
          tabLeaves: [],
          bookShownMin: 2,
          autoAttendance: 'student_declined',
          paidReason: 'The student declined the class, so it is still paid.',
        },
        saved: empty,
        minutesLeft: 8,
      };

    case 'student-tech':
      return {
        session: {
          ...s,
          id: 'demo-student-tech',
          student: { name: 'Yusuf K.', level: 'Level 3 · Quran reading' },
          connections: {
            teacher: [{ from: -6, to: 22 }],
            student: [
              { from: 0, to: 8 },
              { from: 10, to: 18 },
            ],
          },
          network: {
            teacher: [{ from: -6, to: 22, quality: 'good' }],
            student: [
              { from: 0, to: 6, quality: 'good' },
              { from: 6, to: 8, quality: 'poor' },
              { from: 10, to: 14, quality: 'poor' },
              { from: 14, to: 18, quality: 'fair' },
            ],
          },
          speakingPct: 22,
          silences: [],
          slowReplies: [{ at: 3 }],
          noise: [],
          tabLeaves: [],
          cameraOn: true,
          bookShownMin: 13,
          mainBook: {
            kind: 'quran',
            system: { unit: 78, from: 1, to: 10, stoppedAt: 10 },
            log: { unit: 78, from: 1, to: 10 },
            progress: { current: 2, total: 38, daysBehind: 0 },
          },
          addonBook: {
            kind: 'duas',
            system: { unit: 3, from: 6, to: 8, stoppedAt: 6 },
            log: null,
            progress: { current: 3, total: 12, daysBehind: 2 },
            scheduledToday: false,
            taughtSystem: false,
          },
          autoAttendance: 'cut_short_student',
          paidReason: "The class was cut short by the student's internet, so it is still paid.",
        },
        saved: empty,
        minutesLeft: 60,
      };

    case 'submitted':
      return {
        session: { ...s, id: 'demo-submitted', status: 'under_review' },
        saved: {
          edits: {},
          disputes: { noise: { reason: "Noise was from the student's side" } },
          concerns: [],
        },
        minutesLeft: -45,
      };
  }
}

export function isScenarioId(v: unknown): v is ScenarioId {
  return typeof v === 'string' && (scenarioIds as readonly string[]).includes(v);
}
