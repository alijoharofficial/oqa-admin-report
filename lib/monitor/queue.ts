import type { ReviewType } from './types';

export type QueueStatus = 'not_started' | 'in_progress' | 'submitted';
export type QueueFilter = 'all' | 'red_flags' | 'live' | 'overdue';

export interface QueueItem {
  id: string;
  teacher: string;
  student: string;
  startAt: string;
  durationMin: number;
  reviewTypes: ReviewType[];
  classState: 'live' | 'ended';
  /** ISO: class end + 4 hrs. */
  deadlineAt: string;
  /** ISO: class end + 1 hr, when there's a red flag. */
  redFlagDeadlineAt: string | null;
  status: QueueStatus;
}

export const queueStatusLabels: Record<QueueStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  submitted: 'Submitted',
};

/** The deadline that matters most right now (red flags: 1 hr). */
export function activeDeadline(item: QueueItem): number {
  return new Date(item.redFlagDeadlineAt ?? item.deadlineAt).getTime();
}

export function isOverdue(item: QueueItem, now: number): boolean {
  return item.status !== 'submitted' && new Date(item.deadlineAt).getTime() < now;
}

function rank(item: QueueItem): number {
  if (item.status === 'submitted') return 4;
  if (item.reviewTypes.includes('red_flag')) return 0;
  if (item.classState === 'live') return 1;
  return 2;
}

/** 🔴 red flags first → live classes → closest deadline → the rest (submitted last). */
export function sortQueue(items: QueueItem[]): QueueItem[] {
  return [...items].sort((a, b) => rank(a) - rank(b) || activeDeadline(a) - activeDeadline(b));
}

export function filterQueue(items: QueueItem[], filter: QueueFilter, now: number): QueueItem[] {
  switch (filter) {
    case 'all':
      return items;
    case 'red_flags':
      return items.filter((i) => i.reviewTypes.includes('red_flag'));
    case 'live':
      return items.filter((i) => i.classState === 'live');
    case 'overdue':
      return items.filter((i) => isOverdue(i, now));
  }
}

export function queueCounts(items: QueueItem[], now: number): { toReview: number; overdue: number } {
  return {
    toReview: items.filter((i) => i.status !== 'submitted').length,
    overdue: items.filter((i) => isOverdue(i, now)).length,
  };
}

/** The next class to review after `currentId`, in queue order. */
export function nextInQueue(items: QueueItem[], currentId: string): QueueItem | null {
  const open = sortQueue(items).filter((i) => i.status !== 'submitted' && i.id !== currentId);
  return open[0] ?? null;
}
