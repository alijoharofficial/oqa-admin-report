import { buildScenario, type ScenarioId as TeacherScenarioId } from '@/lib/data/mockSessions';
import { monitorConfig } from '@/lib/monitor/config';
import { emptyDraft } from '@/lib/monitor/requirements';
import type { HistoryEntry, MonitorProfile, MonitorSession, PastReview, ReviewType } from '@/lib/monitor/types';
import type { QueueItem } from '@/lib/monitor/queue';
import type { Session } from '@/lib/report/types';

export const monitorScenarioIds = ['sample-clean', 'teacher-changes', 'red-flag', 'live-alert', 'noshow', 'submitted'] as const;
export type MonitorScenarioId = (typeof monitorScenarioIds)[number];

export const monitorScenarioLabels: Record<MonitorScenarioId, string> = {
  'sample-clean': 'Sample, clean class',
  'teacher-changes': 'Teacher changes + disputes',
  'red-flag': 'Red flag (contact-seeking)',
  'live-alert': 'Live now, alert raised',
  noshow: 'Student no-show',
  submitted: 'Already submitted',
};

export function isMonitorScenarioId(v: unknown): v is MonitorScenarioId {
  return typeof v === 'string' && (monitorScenarioIds as readonly string[]).includes(v);
}

const MIN = 60_000;
export const MONITOR_TZ = 'Asia/Karachi';

/** One entry in the mock queue: which scenario it shows and when the class was. */
interface QueueSeed {
  id: string;
  scenario: MonitorScenarioId;
  teacher: string;
  student: string;
  level?: string;
  /** Minutes since the class ended (negative = still running / upcoming end). */
  endedAgo: number;
  types?: ReviewType[];
}

/** 12 mixed classes. The first six are the named scenarios. */
export const queueSeeds: QueueSeed[] = [
  { id: 'c-1001', scenario: 'red-flag', teacher: 'Ustadh Imran', student: 'Zainab K.', level: 'Level 2 · Quran reading', endedAgo: 18 },
  { id: 'c-1002', scenario: 'live-alert', teacher: 'Ustadh Farhan', student: 'Ibrahim T.', endedAgo: -21 },
  { id: 'c-1003', scenario: 'teacher-changes', teacher: 'Ustadha Maryam', student: 'Bilal R.', level: 'Level 2 · Foundation', endedAgo: 110 },
  { id: 'c-1004', scenario: 'sample-clean', teacher: 'Ustadha Maryam', student: 'Duhaa A.', endedAgo: 48 },
  { id: 'c-1005', scenario: 'noshow', teacher: 'Ustadha Sana', student: 'Hamza S.', endedAgo: 125 },
  { id: 'c-1006', scenario: 'submitted', teacher: 'Ustadh Imran', student: 'Aisha M.', endedAgo: 200 },
  { id: 'c-1007', scenario: 'sample-clean', teacher: 'Ustadh Kashif', student: 'Yusuf K.', endedAgo: 290, types: ['probation'] },
  { id: 'c-1008', scenario: 'teacher-changes', teacher: 'Ustadha Hira', student: 'Noor F.', endedAgo: 265, types: ['teacher_changes', 'parent_complaint'] },
  { id: 'c-1009', scenario: 'sample-clean', teacher: 'Ustadh Farhan', student: 'Musa J.', endedAgo: 95 },
  { id: 'c-1010', scenario: 'noshow', teacher: 'Ustadha Hira', student: 'Safiya L.', endedAgo: 30 },
  { id: 'c-1011', scenario: 'sample-clean', teacher: 'Ustadha Sana', student: 'Adam P.', endedAgo: 170, types: ['parent_complaint'] },
  { id: 'c-1012', scenario: 'teacher-changes', teacher: 'Ustadh Kashif', student: 'Maryam D.', endedAgo: 15 },
];

const scenarioDefaults: Record<
  MonitorScenarioId,
  { teacherScenario: TeacherScenarioId; types: ReviewType[]; endedAgo: number }
> = {
  'sample-clean': { teacherScenario: 'held', types: ['sample'], endedAgo: 48 },
  'teacher-changes': { teacherScenario: 'held', types: ['teacher_changes', 'probation'], endedAgo: 110 },
  'red-flag': { teacherScenario: 'held', types: ['red_flag', 'sample'], endedAgo: 18 },
  'live-alert': { teacherScenario: 'held', types: ['probation'], endedAgo: -21 },
  noshow: { teacherScenario: 'student-noshow', types: ['sample'], endedAgo: 125 },
  submitted: { teacherScenario: 'held', types: ['sample'], endedAgo: 200 },
};

function history(seed: string, now: number): HistoryEntry[] {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  const out: HistoryEntry[] = [];
  for (let i = 1; i <= 10; i++) {
    h = (h * 17 + 7) % 9973;
    const noshow = h % 9 === 0;
    const score = noshow ? 5 : Math.round((3.7 + (h % 13) / 10) * 100) / 100;
    out.push({
      date: new Date(now - i * 2 * 24 * 60 * MIN).toISOString(),
      status: noshow ? 'student_noshow' : 'held',
      classScore: Math.min(5, score),
      monitorRating: noshow ? null : Math.min(5, 3 + (h % 5) * 0.5),
    });
  }
  return out;
}

function withTimes(session: Session, endedAgo: number, now: number): Session {
  const start = now - (endedAgo + session.schedule.durationMin) * MIN;
  return {
    ...session,
    schedule: { ...session.schedule, startAt: new Date(start).toISOString() },
    deadlineAt: new Date(start + (session.schedule.durationMin + 120) * MIN).toISOString(),
  };
}

/** Builds one monitor review. `now` anchors every time so mocks line up with the countdowns. */
export function buildMonitorSession(seed: QueueSeed, now: number): MonitorSession {
  const def = scenarioDefaults[seed.scenario];
  const base = buildScenario(def.teacherScenario, new Date(now)).session;
  let session = withTimes(
    {
      ...base,
      id: seed.id,
      teacher: { ...base.teacher, name: seed.teacher },
      student: { name: seed.student, level: seed.level ?? base.student.level },
    },
    seed.endedAgo,
    now,
  );
  const endMs = new Date(session.schedule.startAt).getTime() + session.schedule.durationMin * MIN;
  const submittedAt = new Date(endMs + 25 * MIN).toISOString();

  const ms: MonitorSession = {
    id: seed.id,
    session,
    teacherReport: { edits: {}, disputes: {}, status: 'submitted', submittedAt },
    classState: 'ended',
    reviewTypes: seed.types ?? def.types,
    redFlags: [],
    liveAlerts: [],
    history: history(seed.teacher + seed.student, now),
    submitted: null,
    audit: null,
  };

  switch (seed.scenario) {
    case 'sample-clean':
      // Clean class: a punctual teacher, no flags or edits.
      ms.session = {
        ...session,
        connections: { teacher: [{ from: -6, to: 30 }], student: [{ from: 0.5, to: 30 }] },
        network: { teacher: [{ from: -6, to: 30, quality: 'good' }], student: session.network.student },
        silences: [],
        noise: [],
        tabLeaves: [],
        slowReplies: [{ at: 6 }],
      };
      break;

    case 'teacher-changes':
      ms.session = {
        ...session,
        mainBook: {
          ...session.mainBook,
          system: { unit: 4, from: 13, to: 16, stoppedAt: 15 },
          log: { unit: 4, from: 13, to: 16 },
          progress: { current: 4, total: 19, daysBehind: 0 },
        },
      };
      ms.teacherReport = {
        status: 'submitted',
        submittedAt,
        edits: { main: { unit: 3, from: 11, to: 12, unitReason: 'revision', rangeReason: 'revision' } },
        disputes: {
          noise: { reason: "Noise was from the student's side" },
          silences: { reason: 'Student was reciting a long passage' },
        },
      };
      break;

    case 'red-flag':
      ms.redFlags = [
        {
          id: 'rf1',
          kind: 'contact_seeking',
          at: 12 + 40 / 60,
          sources: ['chat', 'speech'],
          excerpt: '“…send me your WhatsApp number, we can do extra classes outside the academy…” [number removed]',
        },
      ];
      break;

    case 'live-alert': {
      // Class in progress: 9 minutes in, teacher joined 4 min late, alert raised 2 min ago.
      ms.classState = 'live';
      ms.teacherReport = { edits: {}, disputes: {}, status: 'pending', submittedAt: null };
      ms.liveAlerts = [{ kind: 'teacher_not_joined', raisedAt: new Date(now - 2 * MIN).toISOString(), reason: 'Teacher joined 4 min late' }];
      session = {
        ...session,
        connections: { teacher: [{ from: 4, to: 30 }], student: [{ from: 0, to: 30 }] },
        network: {
          teacher: [{ from: 4, to: 30, quality: 'good' }],
          student: [{ from: 0, to: 30, quality: 'good' }],
        },
        silences: [],
        noise: [],
        tabLeaves: [],
        slowReplies: [],
        status: 'draft',
      };
      ms.session = session;
      break;
    }

    case 'noshow':
      break;

    case 'submitted': {
      const draft = emptyDraft();
      draft.ratings = { tajweed: 4, corrects: 5, explains: 4, patience: 4, lesson_plan: 5 };
      draft.feedback = '';
      ms.submitted = {
        draft,
        observation: { watched: [{ from: 0, to: 24 }], liveJoinedAt: null, liveMinutes: 0, lastPlayedAt: endMs + 64 * MIN },
        submittedAt: endMs + 70 * MIN,
      };
      break;
    }
  }
  return ms;
}

export function buildQueue(now: number): QueueItem[] {
  return queueSeeds.map((seed) => {
    const ms = buildMonitorSession(seed, now);
    const start = new Date(ms.session.schedule.startAt).getTime();
    const end = start + ms.session.schedule.durationMin * MIN;
    return {
      id: seed.id,
      teacher: seed.teacher,
      student: seed.student,
      startAt: ms.session.schedule.startAt,
      durationMin: ms.session.schedule.durationMin,
      reviewTypes: ms.reviewTypes,
      classState: ms.classState,
      deadlineAt: new Date(end + monitorConfig.timeliness.reviewWithinHours * 60 * MIN).toISOString(),
      redFlagDeadlineAt: ms.redFlags.length
        ? new Date(end + monitorConfig.timeliness.redFlagDecideWithinHours * 60 * MIN).toISOString()
        : null,
      status: ms.submitted ? 'submitted' : 'not_started',
    };
  });
}

export function buildProfile(): MonitorProfile {
  // The last 20 reviews: identical ratings in 17 of them (85%), so the
  // "Same ratings every time" warning shows in the demo.
  const recentReviews: PastReview[] = Array.from({ length: 20 }, (_, i) => ({
    allRatingsSame: i % 7 !== 3,
    // The oldest one rejected a change, so "Approving everything" only shows
    // once this review approves every change too.
    teacherChangesTotal: i % 3 === 0 || i === 19 ? 1 : 0,
    teacherChangesApproved: i % 3 === 0 ? 1 : 0,
  }));
  return { name: 'Monitor Ayesha', timezone: MONITOR_TZ, recentReviews };
}
