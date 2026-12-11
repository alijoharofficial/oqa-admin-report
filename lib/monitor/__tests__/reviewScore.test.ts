import { describe, expect, it } from 'vitest';
import {
  calculateMonitorReviewScore,
  countRatingsOff,
  liveJoinBand,
  monitorConfig,
  monitorSalaryDeduction,
  reviewQualityWarnings,
  type ReviewScoreInput,
} from '@/lib/monitor';

const END = Date.UTC(2026, 11, 10, 10, 30);
const MIN = 60_000;
const HOUR = 60 * MIN;
const session = { classEndAt: END };
const c = monitorConfig;

const base = (over: Partial<ReviewScoreInput> = {}): ReviewScoreInput => ({
  submittedAt: END + HOUR,
  redFlagDecidedAt: [],
  audit: null,
  liveAlerts: [],
  ...over,
});

const score = (over: Partial<ReviewScoreInput> = {}) => calculateMonitorReviewScore(base(over), session);
const comp = (r: ReturnType<typeof score>, id: string) => r.components.find((x) => x.id === id)!;
const audit = (over: Partial<NonNullable<ReviewScoreInput['audit']>> = {}) => ({
  overturned: 0,
  ratingsOff: 0,
  redFlagError: false,
  ...over,
});

describe('calculateMonitorReviewScore', () => {
  it('has exactly 3 parts: Timeliness 35%, Accuracy 50%, Live response 15%', () => {
    const r = score();
    expect(r.components.map((x) => [x.id, x.weight])).toEqual([
      ['timeliness', 0.35],
      ['accuracy', 0.5],
      ['live', 0.15],
    ]);
    expect(Object.values(c.weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  it('a timely review with no alert and accuracy pending scores 5', () => {
    const r = score();
    expect(r.total).toBe(5);
    expect(r.pendingAudit).toBe(true);
    expect(comp(r, 'accuracy').note).toBe('Pending audit');
  });

  describe('timeliness boundaries', () => {
    const t = (ms: number) => comp(score({ submittedAt: END + ms }), 'timeliness').score;
    it('within 4 hrs (inclusive) = 5', () => {
      expect(t(0)).toBe(5);
      expect(t(4 * HOUR)).toBe(5);
    });
    it('4 to 12 hrs = 3', () => {
      expect(t(4 * HOUR + MIN)).toBe(3);
      expect(t(12 * HOUR)).toBe(3);
    });
    it('12 to 24 hrs = 2', () => {
      expect(t(12 * HOUR + MIN)).toBe(2);
      expect(t(24 * HOUR)).toBe(2);
    });
    it('over 24 hrs = 1', () => {
      expect(t(24 * HOUR + MIN)).toBe(1);
    });
    it('red flag decided after more than 1 hr: −2 extra', () => {
      expect(comp(score({ redFlagDecidedAt: [END + HOUR] }), 'timeliness').score).toBe(5);
      expect(comp(score({ redFlagDecidedAt: [END + HOUR + MIN] }), 'timeliness').score).toBe(3);
    });
    it('never below 1', () => {
      expect(comp(score({ submittedAt: END + 13 * HOUR, redFlagDecidedAt: [END + 2 * HOUR] }), 'timeliness').score).toBe(1);
    });
  });

  describe('accuracy', () => {
    it('pending audit counts as 5', () => {
      expect(comp(score(), 'accuracy').score).toBe(5);
      expect(comp(score(), 'accuracy').pending).toBe(true);
    });
    it('admin agrees = 5', () => {
      const r = score({ audit: audit() });
      expect(comp(r, 'accuracy').score).toBe(5);
      expect(r.pendingAudit).toBe(false);
    });
    it('one overturned decision = 3', () => {
      expect(comp(score({ audit: audit({ overturned: 1 }) }), 'accuracy').score).toBe(3);
    });
    it('a rating 2+ points off admin’s = −2', () => {
      expect(comp(score({ audit: audit({ ratingsOff: 1 }) }), 'accuracy').score).toBe(3);
      expect(comp(score({ audit: audit({ overturned: 1, ratingsOff: 1 }) }), 'accuracy').score).toBe(1);
    });
    it('red flag wrongly rejected or missed = 1', () => {
      expect(comp(score({ audit: audit({ redFlagError: true }) }), 'accuracy').score).toBe(1);
    });
    it('counts only ratings 2+ points off (a 1-point difference doesn’t count)', () => {
      expect(countRatingsOff({ tajweed: 4, patience: 3, corrects: 5 }, { tajweed: 3, patience: 5, corrects: 2 })).toBe(2);
      expect(countRatingsOff({ tajweed: 4 }, { tajweed: 5 })).toBe(0);
    });
  });

  describe('live response', () => {
    const raisedAt = END - 20 * MIN;
    const one = (joinedAfterMin: number | null) =>
      comp(score({ liveAlerts: [{ raisedAt, joinedAt: joinedAfterMin === null ? null : raisedAt + joinedAfterMin * MIN }] }), 'live').score;
    it('no alert = 5', () => expect(comp(score(), 'live').score).toBe(5));
    it('within 3 min (inclusive) = 5', () => {
      expect(one(0.5)).toBe(5);
      expect(one(3)).toBe(5);
    });
    it('3 to 6 min = 3', () => {
      expect(one(3.1)).toBe(3);
      expect(one(6)).toBe(3);
    });
    it('later or not joined = 1', () => {
      expect(one(6.1)).toBe(1);
      expect(one(null)).toBe(1);
    });
    it('already in the class when the alert came = 5', () => {
      expect(one(-4)).toBe(5);
      expect(liveJoinBand(0)).toBe(c.live.alreadyInClassScore);
    });
    it('two alerts are averaged', () => {
      // Joined 5 min after the first (3) and was already in for the second (5) → 4.
      const joinedAt = raisedAt + 5 * MIN;
      const r = score({ liveAlerts: [{ raisedAt, joinedAt }, { raisedAt: raisedAt + 10 * MIN, joinedAt }] });
      expect(comp(r, 'live').score).toBe(4);
    });
  });

  it('total is the weighted sum, rounded to 2 decimals', () => {
    const raisedAt = END - HOUR;
    const r = score({ submittedAt: END + 5 * HOUR, audit: audit({ overturned: 1 }), liveAlerts: [{ raisedAt, joinedAt: raisedAt + 4 * MIN }] });
    // 3×.35 + 3×.5 + 3×.15 = 3
    expect(r.total).toBe(3);
  });
});

describe('quality warnings', () => {
  const recent = (n: number, same: number, approvedAll = true) =>
    Array.from({ length: n }, (_, i) => ({ allRatingsSame: i < same, teacherChangesTotal: 1, teacherChangesApproved: approvedAll ? 1 : 0 }));
  const now = END + HOUR;

  it('very quick review: under 2 min after watching', () => {
    const w = (lastPlayedAgo: number) =>
      reviewQualityWarnings({ submittedAt: now, lastPlayedAt: now - lastPlayedAgo * MIN, teacherChangesTotal: 0, teacherChangesApproved: 0 }, []);
    expect(w(1)).toContain('very_quick');
    expect(w(3)).not.toContain('very_quick');
  });

  it('same ratings: only when more than 80% of the last 20 reviews had all five ratings the same', () => {
    const w = (n: number, same: number) =>
      reviewQualityWarnings({ submittedAt: now, lastPlayedAt: null, teacherChangesTotal: 0, teacherChangesApproved: 0 }, recent(n, same, false));
    expect(w(20, 17)).toContain('same_ratings'); // 85%
    expect(w(20, 16)).not.toContain('same_ratings'); // exactly 80%
    // Older reviews beyond the last 20 don't count.
    expect(w(30, 16)).not.toContain('same_ratings');
    // Fewer than 20 past reviews: never.
    expect(w(10, 10)).not.toContain('same_ratings');
  });

  it('same ratings: never because of the current review alone', () => {
    // The current review's ratings aren't an input at all; with a clean history there is no warning.
    expect(
      reviewQualityWarnings({ submittedAt: now, lastPlayedAt: null, teacherChangesTotal: 0, teacherChangesApproved: 0 }, recent(20, 0, false)),
    ).not.toContain('same_ratings');
  });

  it('approving everything: 100% of teacher changes in the last 20 reviews', () => {
    const w = (approved: number, past: number) =>
      reviewQualityWarnings({ submittedAt: now, lastPlayedAt: null, teacherChangesTotal: 2, teacherChangesApproved: approved }, recent(past, 0));
    expect(w(2, 19)).toContain('approving_everything');
    expect(w(1, 19)).not.toContain('approving_everything');
    expect(w(2, 10)).not.toContain('approving_everything');
  });
});

describe('salary deduction tiers', () => {
  it('one deduction for the score range', () => {
    expect(monitorSalaryDeduction(4)).toBe(0);
    expect(monitorSalaryDeduction(3.99)).toBe(500);
    expect(monitorSalaryDeduction(3.5)).toBe(500);
    expect(monitorSalaryDeduction(3.49)).toBe(1000);
    expect(monitorSalaryDeduction(2.99)).toBe(1500);
    expect(monitorSalaryDeduction(2.49)).toBe(2000);
    expect(monitorSalaryDeduction(1)).toBe(2000);
  });
});
