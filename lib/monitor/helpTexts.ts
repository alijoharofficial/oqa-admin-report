import { scoringConfig } from '@/lib/report/config';
import { monitorConfig as c } from './config';

/**
 * Every ⓘ help text on the monitor review page, in one place so they can be
 * edited without touching components. Lines are separated by "\n"; numbers
 * come from the scoring config. (The Timeliness, Accuracy and Live response
 * popovers live with the score bars in ReviewScoreCard.)
 */

const hours = (n: number) => `${n} hour${n === 1 ? '' : 's'}`;
const redFlagHours = hours(c.timeliness.redFlagDecideWithinHours);
const lowRatings = Array.from({ length: c.feedbackRequiredAtOrBelowRating }, (_, i) => i + 1).join(' or ');

export const monitorHelpTexts = {
  // A. Header
  reviewTypes: [
    'Why this class is in your queue:',
    `• Red flag — something serious was detected (e.g. contact details asked). Decide within ${redFlagHours}.`,
    '• Teacher changes — the teacher edited something or disputed a detection. Approve or reject.',
    '• Sample — a normal quality check.',
    '• Probation — the teacher is new, so classes are checked more closely.',
    '• Parent complaint — a parent complained about this class.',
  ].join('\n'),
  deadline: `Submit within ${hours(c.timeliness.reviewWithinHours)} after class (red flags within ${redFlagHours}). Late reviews lower your Timeliness score.`,
  queue: 'All classes waiting for your review. Red flags are shown first, then live classes, then the closest deadlines.',

  // B. Score cards
  reviewQuality:
    'How well YOU did the review — submitted on time, correct decisions, quick to join live alerts. The marks you give the teacher do NOT affect this.',
  teacherClassScore: `How the class went, out of ${scoringConfig.componentMax}. It updates as you make decisions: accepting a dispute removes a deduction, a negative sign takes −${c.negativeSignConductPenalty} from Conduct, a confirmed red flag makes the class score ${c.redFlagConfirmedClassScore}.`,
  pendingAudit: "Admin hasn't checked this review yet. It counts as full marks until checked.",
  sameRatings: "You've given the same five marks in most of your recent reviews. Please rate each class honestly on what you saw.",
  beforeYouSubmit: 'Things you still need to finish. Submit unlocks when this list is done.',

  // C. Evidence
  joinLive: "Join the class silently — your camera and mic stay off. The teacher and student won't be disturbed.",
  recording: 'The class recording. Coloured markers show detected moments — click one to jump there. Watching is optional.',
  playMoment: 'Jumps to just before this moment in the recording.',
  lessonVsBook: 'Compares the lesson the teacher marked with the pages actually opened during class.',
  teacherReportTab: 'What the teacher submitted. Where they changed something, you can see the system value next to theirs.',
  signalsTab: "Everything the system detected in this class, including red flags (the teacher can't see red flags).",
  historyTab: 'The last classes between this teacher and student, for reference only.',

  // D. Decisions
  redFlag: `Something serious was detected. Play the moment, then Confirm if it really happened or Reject if the system got it wrong. If confirmed, the class score becomes ${c.redFlagConfirmedClassScore} and the admin is informed.`,
  severity: 'How serious it is: Low (minor), Medium (needs action), High (child safety — urgent).',
  action: 'What should happen next: a warning, send it to the admin, call the parent, or suspend the teacher.',
  teacherChange: "The teacher changed what the system recorded. Approve if their reason is correct, Reject if it isn't.",
  disputedSignal: 'The teacher says this detection is wrong. Accept to remove the deduction, Reject to keep it.',
  falseDetection:
    "Tick this if the system detected something that didn't really happen. It helps us improve detection. It doesn't change any score.",

  // E. Class observation
  classObservation:
    "Rate the teacher's teaching from what you saw and heard. Use the hints under each rating. These marks are about the teacher — they never affect your own score.",
  negativeSigns: `Problems you noticed in the teacher's behaviour. Each one takes −${c.negativeSignConductPenalty} from the teacher's Conduct.`,
  recommendation: "Your suggestion for the student, e.g. a level change or more revision. It doesn't affect any score.",

  // F. Outcome
  feedback: `The teacher will see this. Required if you gave a ${lowRatings}, rejected something, or added a negative sign. Be specific and kind — say what to do differently.`,
  adminNote: 'Only the admin sees this. Required when you confirm a red flag.',
  submit: "Sends your review. The teacher's class score becomes final. Admin may re-check some reviews.",
} as const;

export type MonitorHelpId = keyof typeof monitorHelpTexts;
