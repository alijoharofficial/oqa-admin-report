import type {
  AttendanceReason,
  AttendanceStatus,
  ComponentId,
  ConcernCategory,
  LessonReason,
  ReportStatus,
  SignalId,
} from './types';

/** Statuses the teacher can pick, in dropdown order. */
export const attendanceOptions: AttendanceStatus[] = [
  'held',
  'held_short',
  'student_declined',
  'student_noshow',
  'student_late',
  'cut_short_student',
  'cut_short_teacher',
  'rescheduled',
  'student_inactive',
];

export const attendanceLabels: Record<AttendanceStatus, string> = {
  held: 'Held',
  held_short: 'Held, but short',
  student_declined: 'Student declined',
  student_noshow: "Student didn't join",
  student_late: 'Student late',
  cut_short_student: "Cut short (student's internet)",
  cut_short_teacher: 'Cut short (my internet)',
  rescheduled: 'Rescheduled',
  student_inactive: 'Student inactive',
  teacher_absent: 'Teacher absent',
};

export const attendanceReasonLabels: Record<AttendanceReason, string> = {
  didnt_want_class: "Student joined but didn't want class",
  student_internet: "Student's internet failed",
  my_internet: 'My internet failed',
  parent_reschedule: 'Parent asked to reschedule',
  student_inactive: 'Student was silent or inactive',
  other: 'Other',
};

export const lessonReasonLabels: Record<LessonReason, string> = {
  wrong_lesson: 'System picked the wrong lesson',
  revision: 'Revision of an earlier lesson',
  continued_previous: 'Continued the previous lesson',
  not_ready: 'Student not ready',
};

export const statusLabels: Record<ReportStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_review: 'Under review',
  approved: 'Approved',
  auto_submitted: 'Auto-submitted',
};

export const componentLabels: Record<ComponentId, string> = {
  punctuality: 'Punctuality',
  teaching: 'Active teaching',
  curriculum: 'Curriculum',
  conduct: 'Conduct',
  quality: 'Teaching quality',
  report: 'Report on time',
};

export const componentHints: Record<ComponentId, string> = {
  punctuality: 'Joining on time and staying for the whole class',
  teaching: 'Speaking, answering and showing the book',
  curriculum: 'Teaching the right lesson and pages',
  conduct: 'A quiet, steady and alert class',
  quality: "The monitor's rating of the teaching",
  report: 'Sending this report within 2 hours',
};

export const signalLabels: Record<SignalId, string> = {
  teacher_connection: 'Your connection',
  student_connection: "Student's connection",
  book_shown: 'Book shown on screen',
  speaking: 'Your speaking time',
  silences: 'Long silences',
  slow_replies: 'Slow replies to student',
  noise: 'Background noise (your side)',
  tab_leaves: 'Left the class tab',
  tired_signs: 'Signs of tiredness',
  camera: 'Camera',
};

export const disputeReasons: Record<SignalId, string[]> = {
  teacher_connection: ['My connection was fine on my side', 'Power cut in my area', 'Class system problem'],
  student_connection: [],
  book_shown: ['I showed the book in another window', 'Student was reciting from memory', 'We were doing oral revision'],
  speaking: ['Student was reciting most of the class', 'Student was reading aloud', 'Microphone did not pick me up'],
  silences: ['Student was reciting a long passage', 'Student was writing or reading', 'Student was thinking about an answer'],
  slow_replies: ['I was listening to the student recite', 'Student was answering slowly', 'Audio delay'],
  noise: ["Noise was from the student's side", 'Short unavoidable disturbance', 'Sound was the lesson audio'],
  tab_leaves: ['Opened the portal book in a new tab', 'Checked the lesson plan', 'Fixed an audio or video problem'],
  tired_signs: ['I was not tired', 'I was reading closely from the book', 'Wrong person detected'],
  camera: [],
};

export const concernLabels: Record<ConcernCategory, string> = {
  student_behaviour: 'Student behaviour',
  parent_issue: 'Parent issue',
  technical: 'Class system / technical problem',
  wrong_schedule: 'Wrong student or schedule',
  safeguarding: 'Safeguarding concern',
  other: 'Other',
};
