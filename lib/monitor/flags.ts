import type { IconName } from '@/components/ui/Icon';
import { scoringConfig } from '@/lib/report/config';
import type { ScoreResult, SignalId } from '@/lib/report/types';
import { monitorSignalLabels, redFlagKindLabels } from './labels';
import type { MonitorSession } from './types';

export const signalIcons: Record<SignalId, IconName> = {
  teacher_connection: 'wifi',
  student_connection: 'wifi',
  book_shown: 'book',
  speaking: 'mic',
  silences: 'pause',
  slow_replies: 'chat',
  noise: 'volume',
  tab_leaves: 'tab',
  tired_signs: 'moon',
  camera: 'camera',
};

export type MomentKind = 'red_flag' | 'dispute' | 'signal' | 'live_alert';

export interface Moment {
  id: string;
  kind: MomentKind;
  at: number;
  label: string;
  icon: IconName;
  /** Must be played before submitting. */
  required: boolean;
  signal?: SignalId;
}

/** First minute a signal's deduction happened, from the teacher's score receipt. */
export function signalTimes(score: ScoreResult): Partial<Record<SignalId, number>> {
  const out: Partial<Record<SignalId, number>> = {};
  for (const c of score.components)
    for (const d of c.deductions) if (d.signal && d.at !== undefined && out[d.signal] === undefined) out[d.signal] = d.at;
  return out;
}

/**
 * Every moment on the timeline, sorted by time. Red flags and disputed
 * signals are "flagged moments": they must be played before submitting.
 */
export function deriveMoments(ms: MonitorSession, teacherScore: ScoreResult): Moment[] {
  const out: Moment[] = [];
  for (const f of ms.redFlags)
    out.push({ id: `flag-${f.id}`, kind: 'red_flag', at: f.at, label: `Red flag: ${redFlagKindLabels[f.kind]}`, icon: 'flag', required: true });

  const times = signalTimes(teacherScore);
  const s = ms.session;
  for (const id of Object.keys(ms.teacherReport.disputes) as SignalId[]) {
    const at = times[id];
    if (at === undefined) continue;
    out.push({ id: `dispute-${id}`, kind: 'dispute', at, label: `Disputed: ${monitorSignalLabels[id]}`, icon: signalIcons[id], required: true, signal: id });
  }
  const disputed = new Set(Object.keys(ms.teacherReport.disputes));
  const add = (id: SignalId, at: number, label: string) => {
    if (disputed.has(id) && times[id] === at) return;
    out.push({ id: `signal-${id}-${at}`, kind: 'signal', at, label, icon: signalIcons[id], required: false, signal: id });
  };
  for (const n of s.noise) add('noise', n.from, `Background noise, ${Math.round(n.to - n.from)} min`);
  for (const x of s.silences) if (x.minutes > scoringConfig.teaching.silenceMin) add('silences', x.at, `Silence of ${x.minutes} min`);
  for (const x of s.tabLeaves) add('tab_leaves', x.at, 'Teacher left the class tab');
  for (const x of s.tiredSigns) add('tired_signs', x.at, 'Sign of tiredness');
  if (times.teacher_connection !== undefined) add('teacher_connection', times.teacher_connection, "Teacher's connection dropped");

  ms.liveAlerts.forEach((alert, i) => {
    const at = (new Date(alert.raisedAt).getTime() - new Date(s.schedule.startAt).getTime()) / 60_000;
    out.push({ id: `live-alert-${i}`, kind: 'live_alert', at, label: `Live alert: ${alert.reason}`, icon: 'radio', required: false });
  });
  return out.sort((a, b) => a.at - b.at);
}
