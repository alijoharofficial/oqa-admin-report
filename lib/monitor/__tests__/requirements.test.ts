import { describe, expect, it } from 'vitest';
import { buildMonitorSession, queueSeeds, type MonitorScenarioId } from '@/lib/data/monitorMocks';
import {
  addWatched,
  calculateMonitorReviewScore,
  clearDraft,
  emptyDraft,
  filterQueue,
  loadDraft,
  memoryStore,
  nextInQueue,
  observationStatus,
  queueCounts,
  reviewRequirements,
  reviewScoreInput,
  reviewTodos,
  saveDraft,
  shouldWarnOnSwitch,
  sortQueue,
  teacherProvisionalScore,
  windowWatched,
  type MonitorSession,
  type Observation,
  type QueueItem,
  type ReviewDraft,
} from '@/lib/monitor';
import { buildQueue } from '@/lib/data/monitorMocks';

const NOW = Date.UTC(2026, 11, 10, 12, 0);
const ms = (scenario: MonitorScenarioId) => buildMonitorSession(queueSeeds.find((s) => s.scenario === scenario)!, NOW);
const obs = (watched: [number, number][] = [], liveMinutes = 0): Observation => ({
  watched: watched.reduce((l, [a, b]) => addWatched(l, a, b), [] as { from: number; to: number }[]),
  liveJoinedAt: null,
  liveMinutes,
  lastPlayedAt: null,
});
const req = (m: MonitorSession, d: ReviewDraft, o: Observation) =>
  reviewRequirements(m, d, observationStatus(m, o, teacherProvisionalScore(m.session, m.teacherReport)));
const ratings = { tajweed: 4, corrects: 4, explains: 5, patience: 4, lesson_plan: 4 };
const met = (r: ReturnType<typeof req>, id: string) => r.checklist.find((c) => c.id === id)?.met;

describe('conditional sections per scenario', () => {
  it('sample-clean: no decisions, full observation section', () => {
    const r = req(ms('sample-clean'), emptyDraft(), obs());
    expect(r.showDecisions).toBe(false);
    expect(r.classHeld).toBe(true);
    expect(r.showAttendanceCheck).toBe(false);
  });

  it('teacher-changes: one lesson change and two disputes to decide', () => {
    const r = req(ms('teacher-changes'), emptyDraft(), obs());
    expect(r.showDecisions).toBe(true);
    expect(r.items.lessons).toEqual(['main']);
    expect(r.items.disputes.sort()).toEqual(['noise', 'silences']);
    expect(r.items.redFlags).toHaveLength(0);
  });

  it('red-flag: one red flag at 12:40', () => {
    const r = req(ms('red-flag'), emptyDraft(), obs());
    expect(r.items.redFlags).toHaveLength(1);
    expect(r.items.redFlags[0]!.at).toBeCloseTo(12.667, 2);
  });

  it('noshow: section B is replaced by the attendance check', () => {
    const r = req(ms('noshow'), emptyDraft(), obs());
    expect(r.showDecisions).toBe(false);
    expect(r.classHeld).toBe(false);
    expect(r.showAttendanceCheck).toBe(true);
    const wrongHeld = req(ms('noshow'), { ...emptyDraft(), attendanceCheck: { verdict: 'wrong', status: 'held', reason: 'They joined' } }, obs());
    expect(wrongHeld.classHeld).toBe(true);
  });

  it('live-alert: the class is live and the alert is a timeline moment', () => {
    const m = ms('live-alert');
    expect(m.classState).toBe('live');
    const o = observationStatus(m, obs(), teacherProvisionalScore(m.session, m.teacherReport));
    expect(o.moments.some((x) => x.kind === 'live_alert')).toBe(true);
  });

  it('submitted: carries the saved review', () => {
    expect(ms('submitted').submitted?.draft.ratings.tajweed).toBe(4);
  });
});

describe('submit gating', () => {
  it('sample-clean: blocked until all 5 ratings are given; never by watch time', () => {
    const m = ms('sample-clean');
    let r = req(m, emptyDraft(), obs());
    expect(r.checklist.map((c) => c.id)).toEqual(['section_b']);
    expect(r.canSubmit).toBe(false);
    r = req(m, { ...emptyDraft(), ratings: { tajweed: 4, corrects: 4, explains: 4, patience: 4 } }, obs());
    expect(r.canSubmit).toBe(false);
    // Nothing watched at all, and still submittable once rated.
    r = req(m, { ...emptyDraft(), ratings }, obs());
    expect(r.canSubmit).toBe(true);
  });

  it('red-flag: unplayed flagged moments never block Submit', () => {
    const m = ms('red-flag');
    const d: ReviewDraft = {
      ...emptyDraft(),
      ratings,
      redFlags: { rf1: { verdict: 'confirm', severity: 'high', action: 'escalate' } },
      adminNote: 'Escalated.',
    };
    expect(req(m, d, obs()).canSubmit).toBe(true);
    expect(req(m, d, obs([[0, 5]])).canSubmit).toBe(true);
  });

  it('red-flag: a confirmed flag needs severity, action and an admin note', () => {
    const m = ms('red-flag');
    const o = obs([[0, 30]]);
    let r = req(m, { ...emptyDraft(), ratings, redFlags: { rf1: { verdict: 'confirm' } } }, o);
    expect(met(r, 'decisions')).toBe(false);
    expect(r.adminNoteRequired).toBe(true);
    expect(r.missingConditional).toBe(3);
    r = req(m, { ...emptyDraft(), ratings, redFlags: { rf1: { verdict: 'confirm', severity: 'low', action: 'warning' } } }, o);
    expect(met(r, 'decisions')).toBe(true);
    expect(met(r, 'text')).toBe(false);
    // Rejecting the flag needs no note.
    r = req(m, { ...emptyDraft(), ratings, redFlags: { rf1: { verdict: 'reject' } } }, o);
    expect(r.adminNoteRequired).toBe(false);
    expect(r.canSubmit).toBe(true);
  });

  it('teacher-changes: all decisions, reasons and feedback when rejecting', () => {
    const m = ms('teacher-changes');
    const o = obs([[0, 30]]);
    const decided: ReviewDraft = {
      ...emptyDraft(),
      ratings,
      lessons: { main: { verdict: 'approve' } },
      disputes: { noise: { verdict: 'approve' }, silences: { verdict: 'reject' } },
    };
    let r = req(m, decided, o);
    expect(met(r, 'decisions')).toBe(false); // reason missing
    expect(r.feedbackRequired).toBe(true);
    r = req(m, { ...decided, disputes: { ...decided.disputes, silences: { verdict: 'reject', reason: 'other', otherText: ' ' } } }, o);
    expect(met(r, 'decisions')).toBe(false); // "Other" needs text
    r = req(m, { ...decided, disputes: { ...decided.disputes, silences: { verdict: 'reject', reason: 'no_valid_reason' } } }, o);
    expect(met(r, 'decisions')).toBe(true);
    expect(r.canSubmit).toBe(false);
    r = req(m, { ...decided, disputes: { ...decided.disputes, silences: { verdict: 'reject', reason: 'no_valid_reason' } }, feedback: 'Please keep silences short.' }, o);
    expect(r.canSubmit).toBe(true);
  });

  it('a negative sign needs no time (saved silently) and makes feedback required; a 1–2 rating too', () => {
    const m = ms('sample-clean');
    const o = obs([[0, 30]]);
    let r = req(m, { ...emptyDraft(), ratings, negativeSigns: { phone: { at: null } } }, o);
    expect(r.sections.B).toBe(true);
    expect(r.feedbackRequired).toBe(true);
    expect(r.canSubmit).toBe(false);
    r = req(m, { ...emptyDraft(), ratings, negativeSigns: { phone: { at: null } }, feedback: 'Keep the phone away.' }, o);
    expect(r.canSubmit).toBe(true);
    r = req(m, { ...emptyDraft(), ratings: { ...ratings, patience: 2 } }, o);
    expect(r.feedbackWhy).toContain('a rating is 1 or 2');
  });

  it('noshow: attendance check; "wrong" needs a status and reason, and feedback', () => {
    const m = ms('noshow');
    const o = obs([[0, 30]]);
    expect(req(m, emptyDraft(), o).canSubmit).toBe(false);
    expect(req(m, { ...emptyDraft(), attendanceCheck: { verdict: 'correct' } }, o).canSubmit).toBe(true);
    const wrong = req(m, { ...emptyDraft(), attendanceCheck: { verdict: 'wrong', status: 'student_declined' } }, o);
    expect(wrong.sections.B).toBe(false);
    expect(wrong.feedbackRequired).toBe(true);
  });
});

describe('watched coverage', () => {
  it('merges intervals and checks a ±1 min window', () => {
    let w = addWatched([], 0, 5);
    w = addWatched(w, 4, 8);
    w = addWatched(w, 10, 12);
    expect(w).toEqual([{ from: 0, to: 8 }, { from: 10, to: 12 }]);
    expect(windowWatched(w, 7, 1, { from: 0, to: 30 })).toBe(true);
    expect(windowWatched(w, 8.5, 1, { from: 0, to: 30 })).toBe(false);
    expect(windowWatched(w, 11, 1, { from: 0, to: 30 })).toBe(true);
    expect(windowWatched([{ from: 0, to: 1 }], 0, 1, { from: 0, to: 30 })).toBe(true);
  });
});

describe('queue', () => {
  const q = buildQueue(NOW);

  it('has 12 classes sorted red flags → live → closest deadline → submitted', () => {
    expect(q).toHaveLength(12);
    const sorted = sortQueue(q);
    expect(sorted[0]!.reviewTypes).toContain('red_flag');
    expect(sorted[1]!.classState).toBe('live');
    expect(sorted[sorted.length - 1]!.status).toBe('submitted');
    const middle = sorted.slice(2, -1).map((i) => new Date(i.deadlineAt).getTime());
    expect(middle).toEqual([...middle].sort((a, b) => a - b));
  });

  it('filters and counts', () => {
    expect(filterQueue(q, 'red_flags', NOW)).toHaveLength(1);
    expect(filterQueue(q, 'live', NOW)).toHaveLength(1);
    // Two mock classes ended more than 4 hrs ago.
    expect(filterQueue(q, 'overdue', NOW).map((i) => i.id).sort()).toEqual(['c-1007', 'c-1008']);
    expect(queueCounts(q, NOW)).toEqual({ toReview: 11, overdue: 2 });
    const done = q.map((i): QueueItem => (i.id === 'c-1007' ? { ...i, status: 'submitted' } : i));
    expect(queueCounts(done, NOW)).toEqual({ toReview: 10, overdue: 1 });
  });

  it('next class skips the current and submitted ones', () => {
    const sorted = sortQueue(q);
    expect(nextInQueue(q, sorted[0]!.id)!.id).toBe(sorted[1]!.id);
  });
});

describe('queue switching keeps drafts and warns', () => {
  it('saves and restores a draft per session ID', () => {
    const store = memoryStore();
    const d = { ...emptyDraft(), ratings: { tajweed: 3 } };
    const o = obs([[0, 4]]);
    saveDraft(store, 'c-1004', { draft: d, observation: o, savedAt: NOW });
    expect(loadDraft(store, 'c-1009')).toBeNull();
    expect(loadDraft(store, 'c-1004')!.draft.ratings.tajweed).toBe(3);
    expect(loadDraft(store, 'c-1004')!.observation.watched).toEqual([{ from: 0, to: 4 }]);
    clearDraft(store, 'c-1004');
    expect(loadDraft(store, 'c-1004')).toBeNull();
  });

  it('ignores corrupt storage', () => {
    const store = memoryStore();
    store.setItem('oqa-monitor-review:x', '{oops');
    expect(loadDraft(store, 'x')).toBeNull();
  });

  it('warns only when there is unsubmitted input', () => {
    expect(shouldWarnOnSwitch(emptyDraft(), obs(), false)).toBe(false);
    expect(shouldWarnOnSwitch({ ...emptyDraft(), feedback: 'x' }, obs(), false)).toBe(true);
    expect(shouldWarnOnSwitch(emptyDraft(), obs([[0, 2]]), false)).toBe(true);
    expect(shouldWarnOnSwitch({ ...emptyDraft(), feedback: 'x' }, obs(), true)).toBe(false);
  });
});

describe('ratings never change the monitor score', () => {
  const allRated = (v: number) => ({ tajweed: v, corrects: v, explains: v, patience: v, lesson_plan: v });
  const monitorScore = (m: MonitorSession, d: ReviewDraft, o: Observation) => {
    const status = observationStatus(m, o, teacherProvisionalScore(m.session, m.teacherReport));
    reviewRequirements(m, d, status); // same path as the page
    const classEnd = new Date(m.session.schedule.startAt).getTime() + m.session.schedule.durationMin * 60_000;
    return calculateMonitorReviewScore(reviewScoreInput(m, d, o, classEnd + 60 * 60_000), { classEndAt: classEnd });
  };

  it('the same review with all ratings 1 and all ratings 5 gives the same monitor score', () => {
    for (const scenario of ['sample-clean', 'teacher-changes', 'red-flag'] as const) {
      const m = ms(scenario);
      const o = obs([[0, 30]]);
      const low = monitorScore(m, { ...emptyDraft(), ratings: allRated(1) }, o);
      const high = monitorScore(m, { ...emptyDraft(), ratings: allRated(5) }, o);
      expect(low.total).toBe(high.total);
      expect(low.components).toEqual(high.components);
    }
  });

  it('…even though a rating of 1 makes feedback required (a to-do, not a deduction)', () => {
    const m = ms('sample-clean');
    const o = obs([[0, 30]]);
    const d = { ...emptyDraft(), ratings: allRated(1) };
    const r = req(m, d, o);
    expect(r.feedbackRequired).toBe(true);
    expect(r.canSubmit).toBe(false);
    expect(monitorScore(m, d, o).total).toBe(5);
  });

  it('nothing unfinished lowers the score: no watching, no decisions, no feedback', () => {
    const m = ms('teacher-changes');
    expect(monitorScore(m, emptyDraft(), obs()).total).toBe(5);
  });
});

describe('"Before you submit" to-do list', () => {
  const todo = (m: MonitorSession, d: ReviewDraft, o: Observation = obs()) => {
    const status = observationStatus(m, o, teacherProvisionalScore(m.session, m.teacherReport));
    return reviewTodos(m, d, reviewRequirements(m, d, status)).map((t) => t.label);
  };

  it('never asks to watch anything', () => {
    expect(todo(ms('red-flag'), emptyDraft()).some((l) => /watch|play/i.test(l))).toBe(false);
  });

  it('names the reason feedback is needed', () => {
    const d = { ...emptyDraft(), ratings: { tajweed: 4, corrects: 2, explains: 4, patience: 4, lesson_plan: 4 } };
    expect(todo(ms('sample-clean'), d)).toEqual(['Write feedback — you gave a rating of 2']);
  });

  it('lists the red flag, ratings and the admin note', () => {
    const m = ms('red-flag');
    expect(todo(m, emptyDraft())).toEqual(['Decide the red flag', 'Rate the teaching (5 lines)']);
    const list = todo(m, { ...emptyDraft(), redFlags: { rf1: { verdict: 'confirm' } } });
    expect(list).toContain('Pick severity and action for the red flag');
    expect(list).toContain('Write admin note — red flag confirmed');
  });

  it('is empty once everything is done', () => {
    expect(todo(ms('sample-clean'), { ...emptyDraft(), ratings: allRatedFour })).toEqual([]);
  });
});

const allRatedFour = { tajweed: 4, corrects: 4, explains: 4, patience: 4, lesson_plan: 4 };
