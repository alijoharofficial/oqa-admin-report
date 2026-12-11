import { scoringConfig, type ScoringConfig } from './config';
import { drops, totalMinutes } from './derive';
import { signalLabels } from './labels';
import { classMinutes, teacherConnectionRed } from './score';
import type { ComponentId, Disputes, ScoreResult, Session, SignalId } from './types';

export interface SignalRowData {
  id: SignalId;
  label: string;
  value: string;
  /** Sum of component points lost, 0 when none. */
  impact: number;
  component: ComponentId | null;
  /** Shown instead of an impact chip for rows that never count. */
  note?: string;
  disputable: boolean;
  disputed: boolean;
}

const times = (n: number) => (n === 0 ? 'Never' : n === 1 ? 'Once' : `${n} times`);

/** Plain-English signal rows, sorted with the biggest deduction first. */
export function deriveSignals(
  session: Session,
  result: ScoreResult,
  disputes: Disputes,
  config: ScoringConfig = scoringConfig,
): SignalRowData[] {
  if (result.mode !== 'held') return [];

  const impactOf = (id: SignalId) => {
    for (const c of result.components) {
      const pts = c.deductions.filter((d) => d.signal === id).reduce((s, d) => s + d.points, 0);
      if (pts !== 0) return { impact: pts, component: c.id };
    }
    return { impact: 0, component: null };
  };

  const teacherNet = session.network.teacher;
  const studentDrops = drops(session.network.student);
  const silences = session.silences.filter((s) => s.minutes > config.teaching.silenceMin);
  const noise = Math.round(totalMinutes(session.noise));

  const rows: Omit<SignalRowData, 'impact' | 'component' | 'disputable' | 'disputed'>[] = [
    {
      id: 'teacher_connection',
      label: signalLabels.teacher_connection,
      value: teacherConnectionRed(session, config) ? `Unstable (${drops(teacherNet)} drops)` : 'Good',
    },
    {
      id: 'book_shown',
      label: signalLabels.book_shown,
      value: `${session.bookShownMin} of ${classMinutes(session)} min`,
    },
    { id: 'speaking', label: signalLabels.speaking, value: `${session.speakingPct}%` },
    {
      id: 'silences',
      label: signalLabels.silences,
      value: silences.length ? silences.map((s) => `${s.minutes} min`).join(', ') : 'None',
    },
    { id: 'slow_replies', label: signalLabels.slow_replies, value: String(session.slowReplies.length) },
    { id: 'noise', label: signalLabels.noise, value: noise ? `${noise} min` : 'None' },
    { id: 'tab_leaves', label: signalLabels.tab_leaves, value: times(session.tabLeaves.length) },
  ];
  if (session.tiredSigns.length)
    rows.push({ id: 'tired_signs', label: signalLabels.tired_signs, value: times(session.tiredSigns.length) });

  const scored: SignalRowData[] = rows.map((r) => {
    const { impact, component } = impactOf(r.id);
    return { ...r, impact, component, disputable: impact < 0, disputed: !!disputes[r.id] };
  });
  scored.sort((a, b) => a.impact - b.impact);

  scored.push(
    {
      id: 'student_connection',
      label: signalLabels.student_connection,
      value: studentDrops ? `Unstable (${studentDrops} drops)` : 'Good',
      impact: 0,
      component: null,
      note: 'Never counts against you',
      disputable: false,
      disputed: false,
    },
    {
      id: 'camera',
      label: signalLabels.camera,
      value: session.cameraOn ? 'On' : 'Off',
      impact: 0,
      component: null,
      note: 'Camera is optional',
      disputable: false,
      disputed: false,
    },
  );
  return scored;
}
