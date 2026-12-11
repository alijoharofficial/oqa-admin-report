import type { SignalId } from '@/lib/report/types';
import type {
  NegativeSign,
  RatingId,
  Recommendation,
  RedFlagAction,
  RedFlagKind,
  RedFlagSource,
  RejectReason,
  ReviewType,
  Severity,
} from './types';

export const reviewTypeLabels: Record<ReviewType, { emoji: string; label: string }> = {
  red_flag: { emoji: '🔴', label: 'Red flag' },
  teacher_changes: { emoji: '✏️', label: 'Teacher changes' },
  sample: { emoji: '🎲', label: 'Sample' },
  probation: { emoji: '🆕', label: 'Probation' },
  parent_complaint: { emoji: '📞', label: 'Parent complaint' },
};

export const redFlagKindLabels: Record<RedFlagKind, string> = {
  contact_seeking: 'Contact-seeking',
  inappropriate_language: 'Inappropriate language',
  payment_request: 'Asked for payment directly',
  harassment: 'Harassment',
  harsh_language: 'Harsh language',
  outside_invitation: 'Outside invitation',
};

export const redFlagSourceLabels: Record<RedFlagSource, string> = {
  chat: 'chat',
  speech: 'speech',
  screen: 'screen',
};

export const rejectReasonLabels: Record<RejectReason, string> = {
  recording_shows_otherwise: 'Recording shows otherwise',
  no_valid_reason: 'No valid reason given',
  other: 'Other',
};

export const severityLabels: Record<Severity, string> = { low: 'Low', medium: 'Medium', high: 'High' };

export const redFlagActionLabels: Record<RedFlagAction, string> = {
  warning: 'Warning',
  escalate: 'Escalate to admin',
  call_parent: 'Call parent',
  suspend: 'Suspend teacher',
};

export const ratingIds: RatingId[] = ['tajweed', 'corrects', 'explains', 'patience', 'lesson_plan'];

export const ratingLabels: Record<RatingId, string> = {
  tajweed: 'Tajweed / pronunciation accuracy',
  corrects: "Corrects student's mistakes",
  explains: "Explains clearly at the student's level",
  patience: 'Patience & tone',
  lesson_plan: 'Follows lesson plan (Main + Add-on)',
};

/** One-line hints for 1, 3 and 5. */
export const ratingHints: Record<RatingId, { 1: string; 3: string; 5: string }> = {
  tajweed: { 1: 'Frequent errors in the teacher’s own recitation', 3: 'Mostly correct, a few slips', 5: 'Clear and accurate throughout' },
  corrects: { 1: 'Lets mistakes pass', 3: 'Catches the main mistakes', 5: 'Corrects every mistake, gently' },
  explains: { 1: 'Student is often lost', 3: 'Clear most of the time', 5: 'Always pitched at the student’s level' },
  patience: { 1: 'Harsh or dismissive', 3: 'Calm, a little rushed', 5: 'Warm, calm and encouraging' },
  lesson_plan: { 1: 'Ignored the plan', 3: 'Covered part of the plan', 5: 'Main and add-on as planned' },
};

export const negativeSignIds: NegativeSign[] = [
  'too_strict',
  'impatient',
  'personal_talk',
  'distracted',
  'phone',
  'disrespectful',
  'other',
];

export const negativeSignLabels: Record<NegativeSign, string> = {
  too_strict: 'Too strict',
  impatient: 'Impatient',
  personal_talk: 'Irregular / personal talk',
  distracted: 'Distracted',
  phone: 'Busy with phone',
  disrespectful: 'Disrespectful',
  other: 'Other',
};

export const recommendationLabels: Record<Recommendation, string> = {
  none: 'None',
  level_change: 'Level change',
  more_revision: 'More revision',
  teacher_change: 'Teacher change',
  talk_to_parent: 'Talk to parent',
};

/** Signal names from the monitor's point of view (the teacher page says "Your …"). */
export const monitorSignalLabels: Record<SignalId, string> = {
  teacher_connection: "Teacher's connection",
  student_connection: "Student's connection",
  book_shown: 'Book shown on screen',
  speaking: "Teacher's speaking time",
  silences: 'Long silences',
  slow_replies: 'Slow replies to student',
  noise: 'Background noise (teacher side)',
  tab_leaves: 'Left the class tab',
  tired_signs: 'Signs of tiredness',
  camera: 'Camera',
};
