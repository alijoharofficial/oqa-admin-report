import { describe, expect, it } from 'vitest';
import { buildMonitorSession, queueSeeds, type MonitorScenarioId } from '@/lib/data/monitorMocks';
import { calculateReviewedScore, emptyDraft, teacherProvisionalScore, type ReviewDraft } from '@/lib/monitor';
import { scoringConfig } from '@/lib/report';

const NOW = Date.UTC(2026, 11, 10, 12, 0);
const ms = (scenario: MonitorScenarioId) => buildMonitorSession(queueSeeds.find((s) => s.scenario === scenario)!, NOW);
const withQuality = { ...scoringConfig, includeMonitorQualityInClassScore: true };
const draft = (over: Partial<ReviewDraft> = {}): ReviewDraft => ({ ...emptyDraft(), ...over });
const comp = (r: ReturnType<typeof calculateReviewedScore>, id: string) => r.components.find((c) => c.id === id)!;

describe('teacher class score after monitor decisions', () => {
  const tc = ms('teacher-changes');

  it('starts from the teacher page’s provisional score', () => {
    const was = teacherProvisionalScore(tc.session, tc.teacherReport);
    expect(was.total).toBe(4.15);
    expect(was.provisional).toBe(true);
    // No decisions yet: same score.
    expect(calculateReviewedScore(tc.session, tc.teacherReport, draft()).total).toBe(4.15);
  });

  it('approving the lesson change clears the provisional curriculum score', () => {
    const r = calculateReviewedScore(tc.session, tc.teacherReport, draft({ lessons: { main: { verdict: 'approve' } } }));
    expect(comp(r, 'curriculum').score).toBe(5);
    expect(r.total).toBe(4.55);
  });

  it('rejecting the lesson change falls back to the system value (which matches the book record)', () => {
    const r = calculateReviewedScore(tc.session, tc.teacherReport, draft({ lessons: { main: { verdict: 'reject', reason: 'recording_shows_otherwise' } } }));
    expect(comp(r, 'curriculum').score).toBe(5);
  });

  it('accepting a dispute removes the deduction; rejecting keeps it', () => {
    const accepted = calculateReviewedScore(tc.session, tc.teacherReport, draft({ disputes: { noise: { verdict: 'approve' } } }));
    expect(comp(accepted, 'conduct').score).toBe(5);
    const rejected = calculateReviewedScore(tc.session, tc.teacherReport, draft({ disputes: { noise: { verdict: 'reject', reason: 'no_valid_reason' } } }));
    expect(comp(rejected, 'conduct').score).toBe(4.5);
    expect(comp(rejected, 'conduct').deductions[0]!.disputed).toBeUndefined();
  });

  it('all decided: no longer provisional', () => {
    const r = calculateReviewedScore(
      tc.session,
      tc.teacherReport,
      draft({ lessons: { main: { verdict: 'approve' } }, disputes: { noise: { verdict: 'approve' }, silences: { verdict: 'reject', reason: 'no_valid_reason' } } }),
    );
    expect(r.provisional).toBe(false);
    // 4×.2 + 4.5×.25 + 5×.2 + 5×.25 + 5×.1
    expect(r.total).toBe(4.68);
  });

  it('"System got this wrong" removes an undisputed deduction', () => {
    const rf = ms('red-flag');
    const r = calculateReviewedScore(rf.session, rf.teacherReport, draft({ falseDetections: ['noise'] }));
    expect(comp(r, 'conduct').score).toBe(5);
  });

  it('each negative sign is −1 Conduct', () => {
    const s = ms('sample-clean');
    expect(calculateReviewedScore(s.session, s.teacherReport, draft()).total).toBe(5);
    const r = calculateReviewedScore(s.session, s.teacherReport, draft({ negativeSigns: { impatient: { at: 5 }, phone: { at: 9 } } }));
    expect(comp(r, 'conduct').score).toBe(3);
    expect(r.total).toBe(4.5);
  });

  describe('includeMonitorQualityInClassScore', () => {
    const s = ms('sample-clean');
    const ratings = { tajweed: 3, corrects: 4, explains: 4, patience: 5, lesson_plan: 4 };

    it('false (default): ratings do not change the score, current weights stay', () => {
      const r = calculateReviewedScore(s.session, s.teacherReport, draft({ ratings }));
      expect(r.components.map((c) => c.id)).toEqual(['punctuality', 'teaching', 'curriculum', 'conduct', 'report']);
      expect(comp(r, 'punctuality').weight).toBe(0.2);
      expect(r.total).toBe(5);
    });

    it('true: Teaching quality is the rating average, with the new weights', () => {
      const r = calculateReviewedScore(s.session, s.teacherReport, draft({ ratings }), withQuality);
      expect(r.components.map((c) => [c.id, c.weight])).toEqual([
        ['punctuality', 0.15],
        ['teaching', 0.2],
        ['curriculum', 0.15],
        ['conduct', 0.2],
        ['quality', 0.2],
        ['report', 0.1],
      ]);
      expect(comp(r, 'quality').score).toBe(4);
      expect(r.total).toBe(4.8);
    });

    it('true, before any rating: quality is pending at 5', () => {
      const r = calculateReviewedScore(s.session, s.teacherReport, draft(), withQuality);
      expect(comp(r, 'quality').score).toBe(5);
      expect(r.provisional).toBe(true);
    });

    it('true: decisions combine with quality (teacher-changes)', () => {
      const tc = ms('teacher-changes');
      const r = calculateReviewedScore(
        tc.session,
        tc.teacherReport,
        draft({ ratings, lessons: { main: { verdict: 'approve' } }, disputes: { noise: { verdict: 'approve' }, silences: { verdict: 'approve' } } }),
        withQuality,
      );
      // 4×.15 + 5×.2 + 5×.15 + 5×.2 + 4×.2 + 5×.1
      expect(r.total).toBe(4.65);
    });
  });

  it('no-show: only punctuality and report count; attendance confirmed wrong → held', () => {
    const n = ms('noshow');
    expect(calculateReviewedScore(n.session, n.teacherReport, draft()).mode).toBe('no_class');
    const r = calculateReviewedScore(n.session, n.teacherReport, draft({ attendanceCheck: { verdict: 'wrong', status: 'held', reason: 'x' } }));
    expect(r.mode).toBe('held');
  });
});
