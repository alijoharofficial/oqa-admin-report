import { describe, expect, it } from 'vitest';
import { calculateReviewedScore } from '@/lib/monitor';
import { monitorConfig } from '@/lib/monitor/config';
import { scoringConfig } from '@/lib/report/config';
import {
  applyAudit,
  applyRedFlagAction,
  auditDecisions,
  auditImpact,
  auditResultFrom,
  canSignOff,
  classEndMs,
  classScore,
  correctDraft,
  defaultAppConfig,
  leaveDeduction,
  missedBy,
  monitorReviewScores,
  reassignReview,
  reviewBucket,
  reviewQuality,
  salaryDeduction,
  saveConfigVersion,
  setPath,
  toMonitorView,
  toTeacherView,
  validateConfig,
  versionForDate,
  initialVersions,
  type AdminClass,
  type AuditInput,
  type Configs,
} from '@/lib/admin';
import { createAdminDb, previousMonth } from '@/lib/data/adminMocks';
import { createMockAdminApi } from '@/lib/data/adminApi';

const NOW = Date.parse('2026-12-11T14:00:00Z');
const HOUR = 3_600_000;
const cfg: Configs = { scoring: scoringConfig, monitor: monitorConfig };

function auditScenario() {
  const db = createAdminDb('audit-overturn', NOW);
  const draft = db.auditDraft!;
  const item = db.audits.find((a) => a.id === draft.auditId)!;
  const cls = db.classes.find((c) => c.id === item.classId)!;
  return { db, cls, input: draft.input };
}

const accuracy = (cls: AdminClass, input: AuditInput) => {
  const r = auditResultFrom(cls.ms, cls.review.submitted!.draft, input, monitorConfig);
  return reviewQuality(cls, cfg, r)!.components.find((c) => c.id === 'accuracy')!.score;
};

describe('audit overturn', () => {
  it('takes 2 Accuracy per overturned decision and 2 per rating 2+ points off', () => {
    const { cls, input } = auditScenario();
    const agreeAll: AuditInput = { ...input, decisions: Object.fromEntries(Object.keys(input.decisions).map((k) => [k, { agree: true }])), ratings: { ...cls.review.submitted!.draft.ratings } };
    expect(accuracy(cls, agreeAll)).toBe(5);

    const oneOverturn: AuditInput = { ...input, ratings: { ...cls.review.submitted!.draft.ratings } };
    expect(auditResultFrom(cls.ms, cls.review.submitted!.draft, oneOverturn, monitorConfig)).toEqual({ overturned: 1, ratingsOff: 0, redFlagError: false });
    expect(accuracy(cls, oneOverturn)).toBe(3);

    const oneRatingOff: AuditInput = { ...agreeAll, ratings: { ...agreeAll.ratings, tajweed: 3 } }; // monitor gave 5
    expect(accuracy(cls, oneRatingOff)).toBe(3);
    // 1 point off is not counted.
    expect(accuracy(cls, { ...agreeAll, ratings: { ...agreeAll.ratings, tajweed: 4 } })).toBe(5);

    // Both: 5 − 2 − 2.
    expect(accuracy(cls, input)).toBe(1);
  });

  it('a rejected red flag that admin confirms (or a missed one) sets Accuracy to 1', () => {
    const db = createAdminDb('red-flag-open', NOW);
    const rejected = db.classes.find((c) => c.ms.redFlags.length && c.review.submitted?.draft.redFlags[c.ms.redFlags[0]!.id]?.verdict === 'reject')!;
    const f = rejected.ms.redFlags[0]!;
    const input: AuditInput = { decisions: { [`flag:${f.id}`]: { agree: false, correct: 'confirm', reason: 'Heard in the recording' } }, ratings: {}, missedRedFlag: false, note: '' };
    expect(auditResultFrom(rejected.ms, rejected.review.submitted!.draft, input, monitorConfig).redFlagError).toBe(true);
    expect(accuracy(rejected, input)).toBe(1);

    const clean = db.classes.find((c) => !c.ms.redFlags.length && c.review.submitted)!;
    expect(accuracy(clean, { decisions: {}, ratings: {}, missedRedFlag: true, note: '' })).toBe(1);
  });

  it('corrects the teacher class score through the shared engine', () => {
    const { cls, input } = auditScenario();
    const impact = auditImpact(cls, input, cfg)!;
    const sub = cls.review.submitted!;
    const engine = calculateReviewedScore(cls.ms.session, cls.ms.teacherReport, correctDraft(cls.ms, sub.draft, input), scoringConfig);
    expect(impact.after.classScore.total).toBe(engine.total);
    // The overturned dispute puts its deduction back, so the score drops.
    expect(impact.after.classScore.total!).toBeLessThan(impact.before.classScore.total!);
    expect(impact.before.accuracy).toBe(5);
    expect(impact.after.accuracy).toBe(1);

    // After submitting, the class score and review quality use the audit.
    const done = applyAudit(cls, input, NOW, 'Admin', cfg);
    expect(classScore(done, cfg).total).toBe(engine.total);
    expect(reviewQuality(done, cfg)!.total).toBe(impact.after.review.total);
    expect(done.trail.at(-1)!.role).toBe('admin');
  });
});

describe('red flag overturned to Confirmed', () => {
  it('sets the class score to 1 and the monitor Accuracy to 1', () => {
    const db = createAdminDb('red-flag-open', NOW);
    const c = db.cases.find((x) => {
      const cls = db.classes.find((k) => k.id === x.classId)!;
      return cls.review.submitted?.draft.redFlags[x.flagId]?.verdict === 'reject';
    })!;
    const cls = db.classes.find((k) => k.id === c.classId)!;
    expect(classScore(cls, cfg, { cases: db.cases }).total).toBeGreaterThan(1);

    const out = applyRedFlagAction(
      c,
      cls,
      { actions: ['warning', 'call_parent'], parentContacted: 'yes', parentContactedAt: new Date(NOW).toISOString(), note: 'Clear in the chat log', overturnTo: 'confirmed', close: false },
      NOW,
      'Admin',
      cfg,
    );
    expect(out.case.adminDecision).toBe('confirmed');
    expect(out.case.status).toBe('action_taken');
    expect(classScore(out.cls, cfg, { cases: [out.case] }).total).toBe(1);
    expect(reviewQuality(out.cls, cfg)!.components.find((x) => x.id === 'accuracy')!.score).toBe(1);
    expect(out.cls.trail.some((e) => e.field === 'Red flag decision' && e.role === 'admin')).toBe(true);
  });

  it('requires an admin note', () => {
    const db = createAdminDb('red-flag-open', NOW);
    const c = db.cases.find((x) => x.status === 'open')!;
    const cls = db.classes.find((k) => k.id === c.classId)!;
    expect(() => applyRedFlagAction(c, cls, { actions: ['no_action'], parentContacted: 'not_needed', parentContactedAt: null, note: ' ', overturnTo: null, close: true }, NOW, 'Admin', cfg)).toThrow(/note/);
  });
});

describe('reviews: reassign and missed', () => {
  it('reassigning moves the item to the new monitor with a fresh window', () => {
    const db = createAdminDb('overdue', NOW);
    const late = db.classes.find((c) => reviewBucket(c, NOW, cfg) === 'overdue')!;
    const from = late.review.monitorId;
    const to = db.monitors.find((m) => m.id !== from)!.id;
    const moved = reassignReview(late, to, NOW, 'Admin', (id) => id);
    expect(moved.review.monitorId).toBe(to);
    expect(moved.review.reassignments).toEqual([{ from, to, at: new Date(NOW).toISOString(), by: 'Admin' }]);
    expect(reviewBucket(moved, NOW, cfg)).toBe('on_time');
    expect(moved.trail.at(-1)!.value).toMatch(/Reassigned/);
  });

  it("the original monitor's review counts as 1 once 24 hrs have passed since class end", () => {
    const db = createAdminDb('overdue', NOW);
    const late = db.classes.find((c) => reviewBucket(c, NOW, cfg) === 'overdue')!;
    const from = late.review.monitorId;
    const to = db.monitors.find((m) => m.id !== from)!.id;
    const moved = reassignReview(late, to, NOW, 'Admin', (id) => id);
    const end = classEndMs(moved);
    expect(missedBy(moved, end + 23 * HOUR, cfg)).not.toContain(from);
    expect(missedBy(moved, end + 25 * HOUR, cfg)).toContain(from);
    const scores = monitorReviewScores([moved], from, end + 25 * HOUR, cfg);
    expect(scores).toEqual([{ classId: moved.id, score: monitorConfig.missedReviewScore, missed: true }]);
  });

  it('buckets: overdue after 4 hrs, escalated after 12, missed after 24', () => {
    const db = createAdminDb('overdue', NOW);
    const buckets = db.classes.map((c) => reviewBucket(c, NOW, cfg));
    expect(buckets.filter((b) => b === 'overdue')).toHaveLength(3);
    expect(buckets.filter((b) => b === 'escalated')).toHaveLength(1);
    expect(buckets.filter((b) => b === 'missed')).toHaveLength(1);
    const missed = db.classes.find((c) => reviewBucket(c, NOW, cfg) === 'missed')!;
    expect(missedBy(missed, NOW, cfg)).toEqual([missed.review.monitorId]);
  });
});

describe('month-end', () => {
  it.each([
    [4.0, 0],
    [3.99, 500],
    [3.5, 500],
    [3.49, 1000],
    [3.0, 1000],
    [2.99, 1500],
    [2.5, 1500],
    [2.49, 2000],
  ])('average %s → %s PKR', (avg, pkr) => {
    expect(salaryDeduction(avg, cfg)).toBe(pkr);
  });

  it('leave: 3–5 days cost 500 per day beyond 2; more than 5 reassigns students', () => {
    expect(leaveDeduction(2, cfg)).toEqual({ deductionPkr: 0, reassign: false });
    expect(leaveDeduction(3, cfg)).toEqual({ deductionPkr: 500, reassign: false });
    expect(leaveDeduction(5, cfg)).toEqual({ deductionPkr: 1500, reassign: false });
    expect(leaveDeduction(6, cfg)).toEqual({ deductionPkr: 2000, reassign: true });
  });

  it('sign-off is blocked while reviews are open', async () => {
    const db = createAdminDb('month-end-blocked', NOW);
    const month = previousMonth(NOW);
    expect(canSignOff(db.classes, db.months[month]!, NOW)).toEqual({ ok: false, reason: expect.stringMatching(/^2 classes still have open reviews/) });

    const api = createMockAdminApi('month-end-blocked', NOW);
    await expect(api.signOff(month)).rejects.toThrow(/open reviews/);

    const ready = createMockAdminApi('month-end-ready', NOW);
    const view = await ready.signOff(month);
    expect(view.item.signedOff).not.toBeNull();
    await expect(ready.addAdjustment(month, { personId: 't-01', amountPkr: 100, reason: 'x' })).rejects.toThrow(/signed off/);
  });

  it('month-end-ready has teachers and monitors in every deduction tier, and exports', async () => {
    const api = createMockAdminApi('month-end-ready', NOW);
    const view = await api.getView({ id: 'month' });
    const tiers = new Set(view.monthEnd.rows.map((r) => r.tierDeduction));
    expect([...tiers].sort((a, b) => a - b)).toEqual([0, 500, 1000, 1500, 2000]);
    expect(view.monthEnd.canSignOff.ok).toBe(true);
    const csv = await api.exportMonth(view.monthEnd.month, 'csv');
    expect(String(csv.data).split('\n')[0]).toMatch(/^Role,Name/);
    const xlsx = await api.exportMonth(view.monthEnd.month, 'xlsx');
    expect((xlsx.data as Uint8Array).slice(0, 2)).toEqual(new Uint8Array([0x50, 0x4b])); // "PK" zip
  });

  it('manual adjustments need a reason and change the total', async () => {
    const api = createMockAdminApi('month-end-ready', NOW);
    const month = previousMonth(NOW);
    await expect(api.addAdjustment(month, { personId: 't-01', amountPkr: 300, reason: '' })).rejects.toThrow(/reason/);
    const r = await api.addAdjustment(month, { personId: 't-01', amountPkr: 300, reason: 'Late twice without notice' });
    expect(r.item.adjustmentTotal).toBe(300);
    expect(r.item.totalDeduction).toBe(r.item.tierDeduction + r.item.leaveDeduction + 300);
  });
});

describe('settings', () => {
  it('weights must add up to 100%', () => {
    const c = defaultAppConfig();
    expect(validateConfig(c)).toEqual([]);
    const bad = setPath(c, 'scoring.weights.held.teaching', 0.3);
    expect(validateConfig(bad).map((e) => e.path)).toContain('scoring.weights.held');
    expect(() => saveConfigVersion(initialVersions('2026-01-01T00:00:00Z'), bad, { effectiveFrom: '2026-12-12', createdAt: '', createdBy: 'Admin', note: '' })).toThrow(/100%/);
    // Float noise (0.1 + 0.2) still counts as 100.
    const ok = setPath(setPath(c, 'monitor.weights.timeliness', 0.3), 'monitor.weights.live', 0.2);
    expect(validateConfig(ok)).toEqual([]);
  });

  it('saving creates a new version; old reports keep theirs', async () => {
    const api = createMockAdminApi('normal-day', NOW);
    const before = await api.getView({ id: 'month' });
    const cls = before.search.find((s) => s.kind === 'class')!;
    const detail = await api.getClass(cls.id);
    const scoreBefore = detail.classScore.total;

    // Make teaching count for nothing and punctuality for more.
    let next = structuredClone(before.config.config);
    next = setPath(next, 'scoring.weights.held', { punctuality: 0.45, teaching: 0, curriculum: 0.2, conduct: 0.25, report: 0.1 });
    const saved = await api.saveConfig(next, { effectiveFrom: '2026-12-01', note: 'Test' });
    expect(saved.item.version).toBe(2);

    const after = await api.getView({ id: 'month' });
    expect(after.configs.map((v) => v.version)).toEqual([1, 2]);
    expect(after.config.version).toBe(2);
    const again = await api.getClass(cls.id);
    expect(again.version.version).toBe(1);
    expect(again.classScore.total).toBe(scoreBefore);

    expect(versionForDate(after.configs, '2026-11-30').version).toBe(1);
    expect(versionForDate(after.configs, '2026-12-05').version).toBe(2);
  });
});

describe('admin-only data never reaches teacher or monitor APIs', () => {
  it('strips red-flag cases, the presence log, the audit trail and admin audit input', () => {
    const db = createAdminDb('red-flag-open', NOW);
    const cls = db.classes.find((c) => c.ms.redFlags.length && c.review.submitted)!;
    const c = db.cases.find((x) => x.classId === cls.id)!;
    const acted = applyRedFlagAction(
      c,
      cls,
      { actions: ['warning'], parentContacted: 'no', parentContactedAt: null, note: 'SECRET-ADMIN-NOTE', overturnTo: null, close: false },
      NOW,
      'Admin',
      cfg,
    );
    const audited = applyAudit(acted.cls, { decisions: {}, ratings: {}, missedRedFlag: false, note: 'SECRET-AUDIT-NOTE' }, NOW, 'Admin', cfg);

    const teacher = JSON.stringify(toTeacherView(audited));
    expect(teacher).not.toMatch(/redFlag|excerpt|SECRET|trail|liveMinutes|liveJoinedAt|watched|adminNote/i);
    expect(teacher).not.toContain(cls.ms.redFlags[0]!.excerpt);

    const monitorView = toMonitorView(audited);
    const monitor = JSON.stringify(monitorView);
    expect(monitor).not.toMatch(/SECRET|trail|actions|parentContacted/);
    expect(monitorView.submitted!.observation).toEqual({ watched: [], liveJoinedAt: null, liveMinutes: 0, lastPlayedAt: null });
    // Only the counts that feed Accuracy.
    expect(Object.keys(monitorView.audit!)).toEqual(['overturned', 'ratingsOff', 'redFlagError']);
  });
});

describe('scenarios', () => {
  it('normal-day has a few audits pending and no red flags', async () => {
    const v = await createMockAdminApi('normal-day', NOW).getView({ id: 'today' });
    expect(v.counters.redFlags).toBe(0);
    expect(v.counters.audits).toBeGreaterThan(0);
    expect(v.counters.audits).toBeLessThanOrEqual(4);
  });

  it('red-flag-open: one confirmed and one rejected flag wait for admin, first in Today', async () => {
    const v = await createMockAdminApi('red-flag-open', NOW).getView({ id: 'today' });
    const open = v.redFlags.filter((r) => r.status === 'open');
    expect(open.map((r) => r.monitorDecision).sort()).toEqual(['confirmed', 'rejected']);
    expect(v.actions[0]!.kind).toBe('red_flag');
    expect(v.actions[1]!.kind).toBe('red_flag');
  });

  it('complaints: an urgent teacher concern and a parent complaint, urgent pinned first', async () => {
    const v = await createMockAdminApi('complaints', NOW).getView({ id: 'today' });
    const open = v.issues.filter((i) => i.status !== 'resolved');
    expect(open[0]!.urgent).toBe(true);
    expect(open.some((i) => i.kind === 'parent_complaint')).toBe(true);
    expect(v.actions.map((a) => a.kind)).toEqual(expect.arrayContaining(['urgent_concern', 'complaint']));
  });

  it('has about 120 classes, 12 teachers and 4 monitors', () => {
    const db = createAdminDb('normal-day', NOW);
    expect(db.teachers).toHaveLength(12);
    expect(db.monitors).toHaveLength(4);
    expect(db.classes.length).toBeGreaterThanOrEqual(100);
    expect(db.classes.length).toBeLessThanOrEqual(140);
    // Every decision the audit lists can be found again by key.
    const withDecisions = db.classes.find((c) => c.review.submitted && auditDecisions(c.ms, c.review.submitted.draft).length)!;
    expect(auditDecisions(withDecisions.ms, withDecisions.review.submitted!.draft)[0]!.key).toMatch(/:|attendance|check/);
  });
});
