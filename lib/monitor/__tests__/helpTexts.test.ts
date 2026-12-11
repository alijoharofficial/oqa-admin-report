import { describe, expect, it } from 'vitest';
import { monitorConfig, monitorHelpTexts } from '@/lib/monitor';

describe('monitorHelpTexts', () => {
  it('fills every number from the scoring config', () => {
    const c = monitorConfig;
    expect(monitorHelpTexts.deadline).toBe(
      `Submit within ${c.timeliness.reviewWithinHours} hours after class (red flags within 1 hour). Late reviews lower your Timeliness score.`,
    );
    expect(monitorHelpTexts.reviewTypes).toContain('Decide within 1 hour.');
    expect(monitorHelpTexts.negativeSigns).toContain(`takes −${c.negativeSignConductPenalty} from`);
    expect(monitorHelpTexts.teacherClassScore).toContain('out of 5');
    expect(monitorHelpTexts.feedback).toContain('Required if you gave a 1 or 2,');
  });

  it('has no unfilled values', () => {
    for (const text of Object.values(monitorHelpTexts)) expect(text).not.toMatch(/undefined|NaN|\$\{/);
  });
});
