import { scoringConfig as c } from './config';
import { componentHints } from './labels';

/**
 * Help texts shown on the teacher's report page. Kept in one place so the
 * admin can edit them in Settings without touching components.
 */
export const helpTexts = {
  sessionScore: `Your score for this class, out of ${c.componentMax}. It is provisional until a monitor checks any change or dispute.`,
  punctuality: componentHints.punctuality,
  teaching: componentHints.teaching,
  curriculum: componentHints.curriculum,
  conduct: componentHints.conduct,
  report: `Send this report within ${c.report.deadlineHours} hours of the class.`,
  dispute: 'Think a detection is wrong? Dispute it with a reason. A monitor checks the recording.',
  raiseConcern: 'Something the admin should know about (student behaviour, a parent issue, safeguarding). Urgent concerns are handled the same day.',
  monthly: `Your monthly average. No-show classes count at ${c.monthly.noClassWeight * 100}% weight.`,
} as const;

export type HelpId = keyof typeof helpTexts;
