'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useState, type ReactNode } from 'react';
import { ComponentBars } from '@/components/report/ComponentBars';
import { ScoreRing } from '@/components/report/ScoreRing';
import { AutoBadge, Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { TabList } from '@/components/ui/Tabs';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import {
  monitorSignalLabels,
  redFlagKindLabels,
  redFlagSourceLabels,
  signalIcons,
  signalTimes,
} from '@/lib/monitor';
import {
  addonTaught,
  attendanceLabels,
  books,
  componentLabels,
  deriveSignals,
  lessonReasonLabels,
  resolveAttendance,
  resolveBook,
  statusLabels,
  unitLabel,
  type BookEdit,
  type BookRecord,
  type ComponentId,
  type SignalId,
} from '@/lib/report';
import { clockRange, dayLabel, signed } from '@/lib/report/time';
import { mmss, usePlayer } from './PlayerCard';
import { InfoTip } from './InfoTip';
import { useReview } from './ReviewContext';

type TabId = 'report' | 'signals' | 'history';

function Fact({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'danger' | 'success' | 'warning' }) {
  return (
    <div className="min-w-0 rounded-xl bg-soft/60 px-3 py-2.5">
      <dt className="flex items-center gap-1 text-xs text-muted">
        <Tooltip align="start" label={`${label} is locked`} content="Recorded by the class system">
          <Icon name="lock" size={11} className="text-locked" />
        </Tooltip>
        {label}
      </dt>
      <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{value}</dd>
      {hint ? (
        <dd className={cn('text-xs', tone === 'danger' ? 'text-danger' : tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warn-ink' : 'text-muted')}>
          {hint}
        </dd>
      ) : null}
    </div>
  );
}

const range = (kind: BookRecord['kind'], p: { from: number; to: number }) =>
  `${books[kind].rangeWord.toLowerCase()} ${p.from}–${p.to}`;

function LessonRow({ which, book, edit }: { which: 'main' | 'addon'; book: BookRecord; edit: BookEdit | undefined }) {
  const { classConfig, state } = useReview();
  const r = resolveBook(book, edit, classConfig);
  const sys = book.system;
  const changed = r.unitEdited || r.rangeEdited;
  const decision = state.draft.lessons[which]?.verdict;
  const reason = edit?.unitReason ?? edit?.rangeReason;
  return (
    <div className={cn('rounded-xl border px-3.5 py-3', r.review === 'needs_review' || r.review === 'mismatch' ? 'border-warn/50 bg-warn-bg/30' : 'border-line')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          {which === 'main' ? 'Main book' : 'Add-on'} · {books[book.kind].title}
        </p>
        {r.review === 'needs_review' ? (
          decision ? (
            <Chip size="sm" tone={decision === 'approve' ? 'success' : 'danger'}>
              {decision === 'approve' ? 'You approved' : 'You rejected'}
            </Chip>
          ) : (
            <Chip size="sm" tone="warning" icon="hourglass">Needs your decision</Chip>
          )
        ) : r.review === 'auto_accepted' ? (
          <Chip size="sm" tone="success" icon="check">Matches book record</Chip>
        ) : r.review === 'mismatch' ? (
          <Chip size="sm" tone="danger">Doesn&apos;t match book record</Chip>
        ) : (
          <Chip size="sm" tone="success" icon="check">Matches book record</Chip>
        )}
      </div>
      <dl className="mt-2 grid gap-1 text-sm">
        <div className="flex flex-wrap gap-x-2">
          <dt className="w-24 shrink-0 text-muted">System</dt>
          <dd className={cn(changed && 'text-muted line-through decoration-ink/30')}>
            {unitLabel(book.kind, sys.unit)} · {range(book.kind, sys)}
          </dd>
        </div>
        {changed ? (
          <div className="flex flex-wrap gap-x-2">
            <dt className="w-24 shrink-0 text-muted">Teacher</dt>
            <dd className="font-medium text-ink">
              {unitLabel(book.kind, r.position.unit)} · {range(book.kind, r.position)}
              {reason ? <span className="font-normal text-muted"> · “{lessonReasonLabels[reason]}”</span> : null}
            </dd>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-x-2">
          <dt className="w-24 shrink-0 text-muted">Book record</dt>
          <dd className={cn(r.matchesLog === false && 'font-medium text-danger')}>
            {book.log ? `${unitLabel(book.kind, book.log.unit)} · ${range(book.kind, book.log)}` : 'Nothing recorded on screen'}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function TeacherReportTab({ onComponent }: { onComponent: (id: ComponentId) => void }) {
  const { state, teacherScore, reviewedScore, profile, observation } = useReview();
  const ms = state.ms;
  const s = ms.session;
  const rep = ms.teacherReport;
  const tz = profile.timezone;
  const teacherAtt = resolveAttendance(s, rep.edits);
  const attChanged = teacherAtt !== s.autoAttendance;
  const lessonHeld = !['student_noshow', 'student_declined', 'rescheduled', 'teacher_absent'].includes(reviewedScore.attendance);
  const was = teacherScore.total;
  const nowScore = reviewedScore.total;
  const live = ms.classState === 'live';
  const joinedAt = state.obs.liveJoinedAt;

  return (
    <div className="grid gap-5">
      {rep.status === 'pending' ? (
        <p className="flex items-start gap-2 rounded-xl bg-accent-soft px-3.5 py-3 text-sm text-accent">
          <Icon name="hourglass" size={16} className="mt-0.5 shrink-0" />
          The class is still running. The teacher sends their report after class; the system values are shown for now.
        </p>
      ) : null}

      <div>
        <div className="mb-2 flex items-center gap-2">
          <h3 className="text-sm font-semibold text-ink">Class facts</h3>
          <AutoBadge />
        </div>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Fact label="Teacher" value={s.teacher.name} />
          <Fact label="Student" value={s.student.name} hint={s.student.level} />
          <Fact label="Date and time" value={`${dayLabel(s.schedule.startAt, tz)}`} hint={clockRange(s.schedule.startAt, s.schedule.durationMin, tz)} />
          <Fact
            label="Attendance"
            value={attendanceLabels[s.autoAttendance]}
            hint={attChanged ? `Teacher changed to: ${attendanceLabels[teacherAtt]}` : 'Teacher kept it'}
            tone={attChanged ? 'warning' : undefined}
          />
          <Fact
            label="Class paid"
            value={
              <span className={cn('inline-flex items-center gap-1', reviewedScore.paid ? 'text-success' : 'text-danger')}>
                <Icon name={reviewedScore.paid ? 'checkCircle' : 'x'} size={14} /> {reviewedScore.paid ? 'Paid' : 'Not paid'}
              </span>
            }
          />
          <Fact
            label="Teacher report"
            value={rep.status === 'pending' ? 'Not in yet' : rep.status === 'auto_submitted' ? statusLabels.auto_submitted : statusLabels.submitted}
            tone={rep.status === 'auto_submitted' ? 'warning' : undefined}
            hint={rep.status === 'auto_submitted' ? 'Sent by the system after 2 hrs' : undefined}
          />
          <Fact
            label="Review mode"
            value={
              joinedAt
                ? 'Live'
                : live
                  ? 'Live (not joined yet)'
                  : 'Recording'
            }
          />
          {/* Live presence and playback are logged silently for the admin audit screen only. */}
        </dl>
      </div>

      {lessonHeld ? (
        <div>
          <h3 className="mb-2 flex items-center gap-1 text-sm font-semibold text-ink">
            Lesson marked vs book record <InfoTip id="lessonVsBook" label="Lesson marked vs book record" />
          </h3>
          <div className="grid gap-2 md:grid-cols-2">
            <LessonRow which="main" book={s.mainBook} edit={rep.edits.main} />
            {addonTaught(s.addonBook, rep.edits) ? (
              <LessonRow which="addon" book={s.addonBook} edit={rep.edits.addon} />
            ) : (
              <div className="rounded-xl border border-dashed border-line-strong px-3.5 py-3 text-sm text-muted">
                Add-on ({books[s.addonBook.kind].title}) not taught today
                {s.addonBook.scheduledToday ? <span className="text-danger"> · it was scheduled</span> : null}
              </div>
            )}
          </div>
        </div>
      ) : null}

      <div>
        <div className="mb-2">
          <h3 className="flex items-center gap-1 text-sm font-semibold text-ink">
            Teacher&apos;s class score <InfoTip id="teacherClassScore" label="Teacher's class score" />
          </h3>
          <p className="text-xs text-muted">How the class went</p>
        </div>
        <div className="flex flex-col gap-4 rounded-xl border border-line p-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4 sm:flex-col sm:items-center sm:gap-1">
            <ScoreRing value={nowScore} size={104} ariaLabel={nowScore === null ? 'Not scored' : `Teacher class score ${nowScore.toFixed(2)} out of 5`} />
            {was !== null && nowScore !== null && was !== nowScore ? (
              <p className="text-xs text-muted">
                was <span className="font-semibold tabular-nums text-ink">{was.toFixed(2)}</span> → now{' '}
                <span className="font-semibold tabular-nums text-ink">{nowScore.toFixed(2)}</span>
              </p>
            ) : (
              <p className="text-xs text-muted">{rep.status === 'pending'
                  ? 'Until the teacher’s report is in'
                  : reviewedScore.provisional
                    ? 'Provisional'
                    : nowScore === null
                      ? reviewedScore.notScoredReason
                      : 'Final after your review'}</p>
            )}
          </div>
          <div className="min-w-0 flex-1">
            {reviewedScore.components.length ? (
              <ComponentBars components={reviewedScore.components} onOpen={onComponent} />
            ) : (
              <p className="rounded-lg bg-soft px-3 py-2.5 text-[13px]">{reviewedScore.notScoredReason}</p>
            )}
          </div>
        </div>
        <p className="mt-2 text-xs text-muted">Updates live as you decide. Click a bar for the line-by-line receipt.</p>
      </div>
    </div>
  );
}

function SignalsTab() {
  const { state, dispatch, reviewedScore, teacherScore, readOnly, classConfig } = useReview();
  const { seekTo, live } = usePlayer();
  const reduce = useReducedMotion();
  const ms = state.ms;
  const rows = deriveSignals(ms.session, teacherScore, ms.teacherReport.disputes, classConfig);
  const times = signalTimes(teacherScore);
  const impactNow = (id: SignalId) =>
    reviewedScore.components.reduce((sum, c) => sum + c.deductions.filter((d) => d.signal === id).reduce((a, d) => a + d.points, 0), 0);

  return (
    <div className="grid gap-3">
      {ms.redFlags.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-danger/30">
          {ms.redFlags.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-3 border-l-[3px] border-l-danger bg-danger-soft/40 px-4 py-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-danger text-white">
                <Icon name="flag" size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">
                  {redFlagKindLabels[f.kind]} · {mmss(f.at)}
                </span>
                <span className="block text-xs text-muted">Detected in {f.sources.map((x) => redFlagSourceLabels[x]).join(' and ')}</span>
              </span>
              <Chip tone="danger" size="sm" icon="lock">
                Only monitors see this
              </Chip>
              {!live ? (
                <button type="button" onClick={() => seekTo({ at: f.at, id: `flag-${f.id}` })} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                  <Icon name="play" size={11} /> Play
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {rows.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
          {rows.map((row, i) => {
            const at = times[row.id];
            const deducts = row.impact < 0;
            const decision = ms.teacherReport.disputes[row.id] ? state.draft.disputes[row.id]?.verdict : undefined;
            const falseDet = state.draft.falseDetections.includes(row.id);
            const now = impactNow(row.id);
            return (
              <motion.li
                key={row.id}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: reduce ? 0 : i * 0.03, duration: 0.22 }}
                className={cn(
                  'flex flex-wrap items-center gap-x-3 gap-y-2 border-l-[3px] px-4 py-2.5',
                  deducts ? (now < 0 ? 'border-l-danger/60 bg-danger-soft/30' : 'border-l-success/50') : 'border-l-transparent',
                )}
              >
                <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', deducts ? 'bg-danger-soft text-danger' : 'bg-soft text-muted')}>
                  <Icon name={signalIcons[row.id]} size={15} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium text-ink">{monitorSignalLabels[row.id]}</span>
                  <span className="text-xs tabular-nums text-muted">
                    {row.value}
                    {at !== undefined ? ` · at ${mmss(at)}` : ''}
                  </span>
                  {row.disputed ? (
                    <span className="mt-0.5 text-xs text-warn-ink">Teacher disputed: “{ms.teacherReport.disputes[row.id]!.reason}”</span>
                  ) : null}
                </span>
                <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
                  {row.note ? (
                    <Chip tone="neutral" size="sm">{row.note.replace('against you', 'against the teacher')}</Chip>
                  ) : deducts ? (
                    now < 0 ? (
                      <Chip tone="danger" size="sm">
                        {signed(now)} {row.component ? componentLabels[row.component] : ''}
                      </Chip>
                    ) : (
                      <Chip tone="success" size="sm" icon="check">Deduction removed</Chip>
                    )
                  ) : (
                    <Chip tone="success" size="sm" icon="check">No effect</Chip>
                  )}
                  {row.disputed ? (
                    <Chip size="sm" tone={decision === 'approve' ? 'success' : decision === 'reject' ? 'danger' : 'warning'}>
                      {decision === 'approve' ? 'Dispute accepted' : decision === 'reject' ? 'Dispute rejected' : 'Decide in Decisions'}
                    </Chip>
                  ) : deducts ? (
                    <label className={cn('inline-flex items-center gap-1.5 text-xs font-medium text-ink', readOnly && 'opacity-70')}>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--accent)]"
                        checked={falseDet}
                        disabled={readOnly}
                        onChange={(e) =>
                          dispatch({
                            type: 'draft',
                            patch: (d) => ({
                              ...d,
                              falseDetections: e.target.checked ? [...d.falseDetections, row.id] : d.falseDetections.filter((x) => x !== row.id),
                            }),
                          })
                        }
                      />
                      System got this wrong
                    </label>
                  ) : null}
                  {!row.disputed && deducts ? (
                    <InfoTip id="falseDetection" label="System got this wrong" align="end" />
                  ) : null}
                  {at !== undefined && !live ? (
                    <button type="button" onClick={() => seekTo({ at, id: row.disputed ? `dispute-${row.id}` : `signal-${row.id}-${at}` })} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline" aria-label={`Play ${monitorSignalLabels[row.id]} at ${mmss(at)}`}>
                      <Icon name="play" size={11} /> Play
                    </button>
                  ) : null}
                </span>
              </motion.li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-4 text-sm text-muted">
          No lesson was held, so teaching signals don&apos;t count for this class.
        </p>
      )}
    </div>
  );
}

function Sparkline({ values }: { values: (number | null)[] }) {
  const pts = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null);
  if (pts.length < 2) return null;
  const w = 220;
  const h = 48;
  const x = (i: number) => (i / (values.length - 1)) * (w - 8) + 4;
  const y = (v: number) => h - 4 - ((v - 1) / 4) * (h - 8);
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Class score trend, ${pts.map((p) => p.v.toFixed(2)).join(', ')}`} className="max-w-full">
      <line x1={0} x2={w} y1={y(4.5)} y2={y(4.5)} stroke="var(--border-strong)" strokeDasharray="3 3" />
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {pts.map((p) => (
        <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={2.5} fill="var(--accent)" />
      ))}
    </svg>
  );
}

function HistoryTab() {
  const { state, profile } = useReview();
  const h = state.ms.history;
  const chronological = [...h].reverse();
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-soft/60 px-4 py-3">
        <div>
          <p className="text-sm font-medium text-ink">Last {h.length} classes</p>
          <p className="text-xs text-muted">Reference only. Dashed line is the 4.5 target.</p>
        </div>
        <Sparkline values={chronological.map((e) => e.classScore)} />
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="py-1.5 font-medium">Date</th>
            <th className="py-1.5 font-medium">Status</th>
            <th className="py-1.5 text-right font-medium">Class score</th>
            <th className="py-1.5 text-right font-medium">Monitor rating</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {h.map((e) => (
            <tr key={e.date}>
              <td className="py-1.5 pr-3 tabular-nums">{dayLabel(e.date, profile.timezone)}</td>
              <td className="py-1.5 pr-3">{attendanceLabels[e.status]}</td>
              <td className="py-1.5 text-right font-medium tabular-nums">{e.classScore?.toFixed(2) ?? '—'}</td>
              <td className="py-1.5 text-right tabular-nums">{e.monitorRating?.toFixed(1) ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EvidenceTabs({ onComponent }: { onComponent: (id: ComponentId) => void }) {
  const { state, teacherScore, classConfig } = useReview();
  const [tab, setTab] = useState<TabId>('report');
  const deducting = deriveSignals(state.ms.session, teacherScore, state.ms.teacherReport.disputes, classConfig).filter((r) => r.impact < 0).length;
  const flags = state.ms.redFlags.length;
  return (
    <section aria-label="Evidence" className="rounded-card border border-line bg-card shadow-card">
      <div className="px-2 pt-2 sm:px-3">
        <TabList<TabId>
          label="Evidence"
          idPrefix="evidence"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'report', label: "Teacher's report", info: <InfoTip id="teacherReportTab" label="the Teacher's report tab" /> },
            {
              id: 'signals',
              label: 'Signals',
              badge: flags ? (
                <Chip tone="danger" size="sm">{flags} red flag{flags > 1 ? 's' : ''}</Chip>
              ) : deducting ? (
                <Chip tone="neutral" size="sm">{deducting}</Chip>
              ) : undefined,
              info: <InfoTip id="signalsTab" label="the Signals tab" align="center" />,
            },
            { id: 'history', label: 'History', info: <InfoTip id="historyTab" label="the History tab" align="center" /> },
          ]}
        />
      </div>
      <div role="tabpanel" id={`evidence-panel-${tab}`} aria-labelledby={`evidence-tab-${tab}`} className="p-4 sm:p-5">
        {tab === 'report' ? <TeacherReportTab onComponent={onComponent} /> : tab === 'signals' ? <SignalsTab /> : <HistoryTab />}
      </div>
    </section>
  );
}
