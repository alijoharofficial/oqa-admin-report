/**
 * Every ⓘ help text on the admin page. Admins edit these in Settings, so the
 * page reads them from the active config version (`AppConfig.adminHelpTexts`).
 */
export const adminHelpTexts = {
  redFlags:
    'Serious issues detected in class (e.g. contact details requested). Decide the action and contact the parent if needed. Handle the same day.',
  audits:
    "Monitor reviews picked for checking. Agree or overturn each decision. Overturns lower the monitor's accuracy and correct the teacher's class score.",
  overdue:
    'Classes not reviewed in time. Reassign them or review them yourself. After 24 hours they count as a score of 1 for the monitor.',
  concerns: 'Issues raised by teachers or parents. Investigate with the class report and recording, then respond.',
  avgClassScore: "Average of all teachers' class scores in the selected period.",
  avgReviewQuality: "Average of all monitors' review quality (timeliness, accuracy, live response).",
  auditTrail:
    'Every change to this class: what the system recorded, what the teacher changed, what the monitor decided and what the admin decided.',
  monthEnd: 'Monthly averages and salary deductions. Sign off only when every class has a final review.',
  settings:
    'Change rules without code. Each save creates a new version; past reports keep the version they were scored with.',
  onTime: 'Share of reviews submitted within the review deadline after class.',
  openFlags: 'Red flags that still need an admin action or closing.',
  provisional: 'Class scores that can still change because the monitor review is not done yet.',
} as const;

export type AdminHelpId = keyof typeof adminHelpTexts;
export type AdminHelpTexts = Record<AdminHelpId, string>;
