'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Select, TextArea } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Segmented } from '@/components/ui/Segmented';
import { cn } from '@/lib/cn';
import {
  monitorConfig,
  monitorSignalLabels,
  negativeSignIds,
  negativeSignLabels,
  ratingHints,
  ratingIds,
  ratingLabels,
  recommendationLabels,
  redFlagActionLabels,
  redFlagKindLabels,
  redFlagSourceLabels,
  rejectReasonLabels,
  severityLabels,
  type NegativeSign,
  type RatingId,
  type Recommendation,
  type RedFlagAction,
  type RejectableDecision,
  type RejectReason,
  type ReviewDraft,
  type Severity,
} from '@/lib/monitor';
import {
  attendanceLabels,
  attendanceOptions,
  attendanceReasonLabels,
  books,
  componentLabels,
  lessonReasonLabels,
  resolveAttendance,
  resolveBook,
  unitLabel,
  type AttendanceStatus,
  type SignalId,
} from '@/lib/report';
import { signed } from '@/lib/report/time';
import { mmss, usePlayer } from './PlayerCard';
import type { MonitorHelpId } from '@/lib/monitor/helpTexts';
import { InfoTip } from './InfoTip';
import { useReview } from './ReviewContext';

/* ---------- Building blocks ---------- */

export function SectionCard({
  id,
  letter,
  title,
  subtitle,
  complete,
  children,
  help,
}: {
  id: string;
  letter: string;
  title: string;
  subtitle?: ReactNode;
  complete: boolean;
  children: ReactNode;
  /** ⓘ shown right after the title. */
  help?: MonitorHelpId;
}) {
  const [open, setOpen] = useState(true);
  const [animating, setAnimating] = useState(false);
  const reduce = useReducedMotion();
  const { state } = useReview();
  // Play the check animation only when a section becomes complete (not on load or restore).
  const prev = useRef<{ complete: boolean; key: number } | null>(null);
  const [justDone, setJustDone] = useState(0);
  useEffect(() => {
    if (prev.current && prev.current.key === state.restoredKey && !prev.current.complete && complete) setJustDone(Date.now());
    prev.current = { complete, key: state.restoredKey };
  }, [complete, state.restoredKey]);

  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-40 rounded-card border border-line bg-card shadow-card">
      {/* The whole header row toggles the section. The toggle is a layer behind the
          content so an ⓘ (its own button) can sit right after the title. */}
      <div className="relative">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          aria-labelledby={`${id}-title`}
          onClick={() => setOpen((v) => !v)}
          className="absolute inset-0 rounded-card transition hover:bg-soft/50"
        />
        <div className="pointer-events-none relative flex w-full items-center gap-3 px-4 py-3.5 text-left sm:px-5">
          <span
            className={cn(
              'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-colors',
              complete ? 'bg-success text-white' : 'bg-soft text-muted ring-1 ring-line-strong',
            )}
            aria-hidden
          >
            {complete ? <Icon key={justDone} name="check" size={13} strokeWidth={3} className={justDone ? 'check-pop' : ''} /> : letter}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h2 id={`${id}-title`} className="font-serif text-lg font-semibold leading-tight text-ink">
                {title}
                <span className="sr-only">{complete ? ', complete' : ', not complete'}</span>
              </h2>
              {help ? (
                <span className="pointer-events-auto">
                  <InfoTip id={help} label={title} />
                </span>
              ) : null}
            </div>
            {subtitle ? <span className="block text-xs text-muted">{subtitle}</span> : null}
          </div>
          <Icon name="chevronDown" size={18} className={cn('shrink-0 text-muted transition-transform', !open && '-rotate-90')} />
        </div>
      </div>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            id={`${id}-body`}
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            // Clip only while opening/closing, so help popovers inside aren't cut off.
            onAnimationStart={() => setAnimating(true)}
            onAnimationComplete={() => setAnimating(false)}
            className={animating ? 'overflow-hidden' : undefined}
          >
            <div className="border-t border-line px-4 pb-4 pt-3 sm:px-5">{children}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

function RejectReasonPicker({ value, onChange, disabled }: { value: RejectableDecision; onChange: (v: RejectableDecision) => void; disabled?: boolean }) {
  const missing = !value.reason;
  return (
    <div className="mt-2.5 grid gap-2 rounded-xl bg-danger-soft/40 p-3">
      <label className="text-xs font-medium text-ink">
        Why are you rejecting it? <span className="text-danger">*</span>
        <span className="mt-1 block">
          <Select
            value={value.reason ?? ''}
            invalid={missing}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, reason: e.target.value as RejectReason })}
          >
            <option value="" disabled>
              Pick a reason
            </option>
            {(Object.keys(rejectReasonLabels) as RejectReason[]).map((r) => (
              <option key={r} value={r}>
                {rejectReasonLabels[r]}
              </option>
            ))}
          </Select>
        </span>
      </label>
      {value.reason === 'other' ? (
        <TextArea
          label="Other reason"
          value={value.otherText ?? ''}
          max={monitorConfig.otherTextMax}
          rows={2}
          invalid={!value.otherText?.trim()}
          placeholder="A short reason"
          onChange={(t) => onChange({ ...value, otherText: t })}
        />
      ) : null}
    </div>
  );
}

function DecisionItem({
  title,
  meta,
  detail,
  value,
  onChange,
  approveLabel = 'Approve',
  rejectLabel = 'Reject',
  momentAt,
  momentId,
  help,
}: {
  help?: { id: MonitorHelpId; label: string };
  title: ReactNode;
  meta?: ReactNode;
  detail?: ReactNode;
  value: RejectableDecision | undefined;
  onChange: (v: RejectableDecision) => void;
  approveLabel?: string;
  rejectLabel?: string;
  momentAt?: number;
  momentId?: string;
}) {
  const { readOnly } = useReview();
  const { seekTo, live } = usePlayer();
  const v = value ?? {};
  return (
    <li className="rounded-xl border border-line px-3.5 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-sm font-medium text-ink">
            {title}
            {help ? <InfoTip id={help.id} label={help.label} /> : null}
          </p>
          {meta ? <p className="text-xs text-muted">{meta}</p> : null}
        </div>
        {momentAt !== undefined && !live ? (
          <span className="inline-flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => seekTo({ at: momentAt, id: momentId ?? '' })}
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              <Icon name="play" size={11} /> Play moment
            </button>
            <InfoTip id="playMoment" label="Play moment" align="end" />
          </span>
        ) : null}
      </div>
      {detail ? <div className="mt-1.5 text-[13px] text-ink">{detail}</div> : null}
      <Segmented
        className="mt-2.5"
        label={typeof title === 'string' ? title : 'Decision'}
        disabled={readOnly}
        value={v.verdict}
        onChange={(verdict) => onChange(verdict === 'approve' ? { verdict } : { ...v, verdict })}
        options={[
          { value: 'approve', label: approveLabel, icon: 'check', tone: 'success' },
          { value: 'reject', label: rejectLabel, icon: 'x', tone: 'danger' },
        ]}
      />
      {v.verdict === 'reject' ? <RejectReasonPicker value={v} onChange={onChange} disabled={readOnly} /> : null}
    </li>
  );
}

/* ---------- Section A ---------- */

function SectionDecisions() {
  const { state, dispatch, req, teacherScore, readOnly, classConfig } = useReview();
  const { seekTo, live } = usePlayer();
  const ms = state.ms;
  const s = ms.session;
  const rep = ms.teacherReport;
  const d = state.draft;
  const set = (patch: (d: ReviewDraft) => ReviewDraft) => dispatch({ type: 'draft', patch });
  const items = req.items;
  const impact = (id: SignalId) => {
    for (const c of teacherScore.components) {
      const pts = c.deductions.filter((x) => x.signal === id).reduce((a, x) => a + x.points, 0);
      if (pts) return { pts, component: c.id, at: c.deductions.find((x) => x.signal === id && x.at !== undefined)?.at };
    }
    return null;
  };
  const changes = (items.attendance ? 1 : 0) + items.lessons.length + items.disputes.length;

  return (
    <SectionCard
      id="section-a"
      letter="A"
      title="Decisions"
      subtitle="Every item here must be decided."
      complete={req.sections.A}
    >
      {items.redFlags.length ? (
        <ul className="grid gap-2">
          {items.redFlags.map((f) => {
            const dec = d.redFlags[f.id] ?? {};
            const setFlag = (p: Partial<typeof dec>) => set((x) => ({ ...x, redFlags: { ...x.redFlags, [f.id]: { ...x.redFlags[f.id], ...p } } }));
            return (
              <li key={f.id} className="rounded-xl border border-danger/30 border-l-4 border-l-danger bg-danger-soft/25 px-3.5 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-danger">
                      <Icon name="flag" size={14} /> {redFlagKindLabels[f.kind]} at {mmss(f.at)}
                      <InfoTip id="redFlag" label="a red flag" />
                    </p>
                    <p className="text-xs text-muted">Detected in {f.sources.map((x) => redFlagSourceLabels[x]).join(' and ')}</p>
                  </div>
                  {!live ? (
                    <span className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => seekTo({ at: f.at, id: `flag-${f.id}` })} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                        <Icon name="play" size={11} /> Play moment
                      </button>
                      <InfoTip id="playMoment" label="Play moment" align="end" />
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 rounded-lg bg-card/80 px-2.5 py-2 text-[13px] italic text-ink">{f.excerpt}</p>
                <Segmented
                  className="mt-2.5"
                  label={`Red flag at ${mmss(f.at)}`}
                  disabled={readOnly}
                  value={dec.verdict}
                  onChange={(verdict) => setFlag({ verdict, decidedAt: Date.now() })}
                  options={[
                    { value: 'confirm', label: 'Confirm', icon: 'check', tone: 'danger' },
                    { value: 'reject', label: 'Reject', icon: 'x', tone: 'accent' },
                  ]}
                />
                {dec.verdict === 'confirm' ? (
                  <div className="mt-2.5 grid gap-2.5 rounded-xl bg-card/70 p-3">
                    <div>
                      <p className="mb-1 text-xs font-medium text-ink">
                        Severity <span className="text-danger">*</span> <InfoTip id="severity" label="Severity" />
                      </p>
                      <Segmented<Severity>
                        size="sm"
                        label="Severity"
                        disabled={readOnly}
                        value={dec.severity}
                        onChange={(severity) => setFlag({ severity })}
                        options={(Object.keys(severityLabels) as Severity[]).map((v) => ({
                          value: v,
                          label: severityLabels[v],
                          tone: v === 'high' ? 'danger' : v === 'medium' ? 'warning' : 'accent',
                        }))}
                      />
                    </div>
                    <label className="text-xs font-medium text-ink">
                      Action <span className="text-danger">*</span> <InfoTip id="action" label="Action" />
                      <span className="mt-1 block">
                        <Select value={dec.action ?? ''} invalid={!dec.action} disabled={readOnly} onChange={(e) => setFlag({ action: e.target.value as RedFlagAction })}>
                          <option value="" disabled>
                            Pick an action
                          </option>
                          {(Object.keys(redFlagActionLabels) as RedFlagAction[]).map((a) => (
                            <option key={a} value={a}>
                              {redFlagActionLabels[a]}
                            </option>
                          ))}
                        </Select>
                      </span>
                    </label>
                    <p className="flex items-start gap-1.5 text-xs text-muted">
                      <Icon name="shield" size={13} className="mt-px shrink-0" /> Never share red-flag details with the teacher. Add a private admin note below.
                    </p>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {changes ? (
        <div className={cn(items.redFlags.length && 'mt-4')}>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Teacher changes</p>
          <ul className="grid gap-2">
            {items.attendance ? (
              <DecisionItem
                title="Attendance change"
                help={{ id: 'teacherChange', label: "the teacher's attendance change" }}
                meta={
                  <>
                    System: <span className="font-medium text-ink">{attendanceLabels[s.autoAttendance]}</span> → Teacher:{' '}
                    <span className="font-medium text-ink">{attendanceLabels[resolveAttendance(s, rep.edits)]}</span>
                  </>
                }
                detail={
                  rep.edits.attendance?.reason ? (
                    <span className="text-muted">
                      Reason: “
                      {rep.edits.attendance.reason === 'other' ? rep.edits.attendance.otherText : attendanceReasonLabels[rep.edits.attendance.reason]}”
                    </span>
                  ) : null
                }
                value={d.attendance}
                onChange={(v) => set((x) => ({ ...x, attendance: v }))}
              />
            ) : null}
            {items.lessons.map((w) => {
              const book = w === 'main' ? s.mainBook : s.addonBook;
              const edit = rep.edits[w]!;
              const r = resolveBook(book, edit, classConfig);
              const rw = books[book.kind].rangeWord.toLowerCase();
              const reason = edit.unitReason ?? edit.rangeReason;
              return (
                <DecisionItem
                  key={w}
                  title={`${w === 'main' ? 'Main book' : 'Add-on'} lesson change`}
                  help={{ id: 'teacherChange', label: "the teacher's lesson change" }}
                  meta={
                    <>
                      System: <span className="font-medium text-ink">{unitLabel(book.kind, book.system.unit)}, {rw} {book.system.from}–{book.system.to}</span> → Teacher:{' '}
                      <span className="font-medium text-ink">{unitLabel(book.kind, r.position.unit)}, {rw} {r.position.from}–{r.position.to}</span>
                    </>
                  }
                  detail={
                    <span className="text-muted">
                      {reason ? <>Reason: “{lessonReasonLabels[reason]}”. </> : null}
                      Book record: {book.log ? `${unitLabel(book.kind, book.log.unit)}, ${rw} ${book.log.from}–${book.log.to}` : 'nothing recorded'}.
                    </span>
                  }
                  value={d.lessons[w]}
                  onChange={(v) => set((x) => ({ ...x, lessons: { ...x.lessons, [w]: v } }))}
                />
              );
            })}
            {items.disputes.map((id) => {
              const imp = impact(id);
              return (
                <DecisionItem
                  key={id}
                  title={`Disputed: ${monitorSignalLabels[id]}`}
                  help={{ id: 'disputedSignal', label: 'a disputed signal' }}
                  meta={imp ? `${signed(imp.pts)} ${componentLabels[imp.component]}${imp.at !== undefined ? ` · at ${mmss(imp.at)}` : ''}` : undefined}
                  detail={<span className="text-muted">Teacher says: “{rep.disputes[id]!.otherText || rep.disputes[id]!.reason}”</span>}
                  value={d.disputes[id]}
                  onChange={(v) => set((x) => ({ ...x, disputes: { ...x.disputes, [id]: v } }))}
                  approveLabel="Accept (remove deduction)"
                  rejectLabel="Reject (keep)"
                  momentAt={imp?.at}
                  momentId={`dispute-${id}`}
                />
              );
            })}
          </ul>
        </div>
      ) : null}

      {d.falseDetections.length ? (
        <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-soft px-3 py-2 text-xs text-ink">
          <Icon name="info" size={13} className="mt-px shrink-0 text-muted" />
          Marked as a false detection (from the Signals tab): {d.falseDetections.map((x) => monitorSignalLabels[x]).join(', ')}. The deduction is removed.
        </p>
      ) : null}
    </SectionCard>
  );
}

/* ---------- Section B ---------- */

function RatingRow({ id }: { id: RatingId }) {
  const { state, dispatch, readOnly } = useReview();
  const value = state.draft.ratings[id];
  const focused = state.focusedRating === id;
  const hints = ratingHints[id];
  return (
    <li className={cn('rounded-xl px-2.5 py-2 transition-colors', focused ? 'bg-accent-soft/60' : '')}>
      <div className="flex flex-col items-start gap-1.5">
        <p className="text-sm text-ink">{ratingLabels[id]}</p>
        <Segmented<number>
          size="sm"
          label={ratingLabels[id]}
          disabled={readOnly}
          value={value}
          onFocus={() => dispatch({ type: 'focusRating', id })}
          onChange={(v) => {
            dispatch({ type: 'focusRating', id });
            dispatch({ type: 'draft', patch: (d) => ({ ...d, ratings: { ...d.ratings, [id]: v } }) });
          }}
          options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: n, tone: n <= 2 ? 'danger' : n === 3 ? 'warning' : 'success' }))}
        />
      </div>
      <p className="mt-1 text-[11px] text-muted">
        {value === 1 || value === 3 || value === 5 ? (
          <>
            <span className="font-semibold text-ink">{value}:</span> {hints[value]}
          </>
        ) : (
          <>
            <span className="font-semibold">1</span> {hints[1]} · <span className="font-semibold">3</span> {hints[3]} · <span className="font-semibold">5</span> {hints[5]}
          </>
        )}
      </p>
    </li>
  );
}

function NegativeSigns() {
  const { state, dispatch, readOnly } = useReview();
  const signs = state.draft.negativeSigns;
  const set = (patch: (d: ReviewDraft) => ReviewDraft) => dispatch({ type: 'draft', patch });
  const toggle = (tag: NegativeSign) =>
    set((d) => {
      const next = { ...d.negativeSigns };
      if (next[tag]) delete next[tag];
      // Silently save the class minute it was ticked (live minute or player
      // position) for the admin audit screen. Never shown to the monitor.
      else next[tag] = { at: Math.round(state.playback.position * 60) / 60 };
      return { ...d, negativeSigns: next };
    });
  const other = signs.other;

  return (
    <div>
      <p className="mb-1.5 text-sm text-ink">
        Negative signs observed <InfoTip id="negativeSigns" label="Negative signs observed" />{' '}
        <span className="text-xs text-muted">· each one is −{monitorConfig.negativeSignConductPenalty} Conduct</span>
      </p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Negative signs">
        {negativeSignIds.map((tag) => {
          const on = !!signs[tag];
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={on}
              disabled={readOnly}
              onClick={() => toggle(tag)}
              className={cn(
                'inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs font-medium transition hover:-translate-y-px disabled:pointer-events-none',
                on ? 'border-danger bg-danger-soft text-danger' : 'border-line-strong bg-card text-ink hover:bg-soft',
              )}
            >
              {on ? <Icon name="check" size={12} /> : <Icon name="plus" size={12} />}
              {negativeSignLabels[tag]}
            </button>
          );
        })}
      </div>
      {other ? (
        <div className="mt-2">
          <TextArea
            label="Describe the negative sign"
            value={other.otherText ?? ''}
            rows={1}
            max={monitorConfig.otherTextMax}
            invalid={!other.otherText?.trim()}
            placeholder="What did you see?"
            onChange={(t) => set((d) => ({ ...d, negativeSigns: { ...d.negativeSigns, other: { ...other, otherText: t } } }))}
          />
        </div>
      ) : null}
    </div>
  );
}

function AttendanceCheck() {
  const { state, dispatch, req, readOnly } = useReview();
  const c = state.draft.attendanceCheck;
  const set = (p: Partial<ReviewDraft['attendanceCheck']>) =>
    dispatch({ type: 'draft', patch: (d) => ({ ...d, attendanceCheck: { ...d.attendanceCheck, ...p } }) });
  return (
    <div>
      <p className="text-sm text-ink">
        No class was held. Recorded status: <span className="font-semibold">{attendanceLabels[req.baseAttendance]}</span>
      </p>
      <Segmented
        className="mt-2"
        label="Confirm attendance status"
        disabled={readOnly}
        value={c.verdict}
        onChange={(verdict) => set(verdict === 'correct' ? { verdict, status: undefined, reason: undefined } : { verdict })}
        options={[
          { value: 'correct', label: 'Correct', icon: 'check', tone: 'success' },
          { value: 'wrong', label: 'Wrong', icon: 'x', tone: 'danger' },
        ]}
      />
      {c.verdict === 'wrong' ? (
        <div className="mt-2.5 grid gap-2 rounded-xl bg-danger-soft/40 p-3">
          <label className="text-xs font-medium text-ink">
            Correct status <span className="text-danger">*</span>
            <span className="mt-1 block">
              <Select value={c.status ?? ''} invalid={!c.status} disabled={readOnly} onChange={(e) => set({ status: e.target.value as AttendanceStatus })}>
                <option value="" disabled>
                  Pick the correct status
                </option>
                {[...attendanceOptions, 'teacher_absent' as const]
                  .filter((o) => o !== req.baseAttendance)
                  .map((o) => (
                    <option key={o} value={o}>
                      {attendanceLabels[o]}
                    </option>
                  ))}
              </Select>
            </span>
          </label>
          <TextArea label="Reason" value={c.reason ?? ''} max={monitorConfig.otherTextMax} rows={2} invalid={!c.reason?.trim()} placeholder="What does the recording show?" onChange={(t) => set({ reason: t })} />
        </div>
      ) : null}
    </div>
  );
}

function SectionObservation() {
  const { state, dispatch, req, readOnly, classConfig } = useReview();
  const showRatings = req.classHeld;
  return (
    <SectionCard
      id="section-b"
      letter={req.showDecisions ? 'B' : 'A'}
      title={showRatings ? 'Class observation' : 'Attendance'}
      help={showRatings ? 'classObservation' : undefined}
      subtitle={
        showRatings
          ? `Rate the teaching. ${classConfig.includeMonitorQualityInClassScore ? 'The average becomes Teaching quality in the class score.' : 'Press 1–5 to rate the highlighted line.'}`
          : 'Only an attendance check is needed.'
      }
      complete={req.sections.B}
    >
      {req.showAttendanceCheck ? <AttendanceCheck /> : null}
      {showRatings ? (
        <div className={cn('grid gap-4', req.showAttendanceCheck && 'mt-4 border-t border-line pt-4')}>
          <ul className="-mx-2.5 grid gap-0.5">
            {ratingIds.map((id) => (
              <RatingRow key={id} id={id} />
            ))}
          </ul>
          <NegativeSigns />
          <label className="text-sm text-ink">
            Student recommendation <InfoTip id="recommendation" label="Student recommendation" />
            <span className="mt-1 block">
              <Select
                value={state.draft.recommendation}
                disabled={readOnly}
                onChange={(e) => dispatch({ type: 'draft', patch: (d) => ({ ...d, recommendation: e.target.value as Recommendation }) })}
              >
                {(Object.keys(recommendationLabels) as Recommendation[]).map((r) => (
                  <option key={r} value={r}>
                    {recommendationLabels[r]}
                  </option>
                ))}
              </Select>
            </span>
          </label>
        </div>
      ) : null}
    </SectionCard>
  );
}

/* ---------- Section C ---------- */

function SectionOutcome() {
  const { state, dispatch, req, teacherScore, reviewedScore, readOnly } = useReview();
  const was = teacherScore.total;
  const now = reviewedScore.total;
  const d = state.draft;
  const letter = String.fromCharCode(65 + Number(req.showDecisions) + 1);
  return (
    <SectionCard id="section-c" letter={letter} title="Outcome" complete={req.sections.C}>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-soft/60 px-3.5 py-3">
        <span className="flex items-center gap-1.5 text-sm text-muted">
          <Icon name="lock" size={12} className="text-locked" /> Final class score
        </span>
        <span className="text-sm tabular-nums">
          {now === null ? (
            <span className="text-muted">Not scored</span>
          ) : was !== null && was !== now ? (
            <>
              <span className="text-muted">was {was.toFixed(2)} → now </span>
              <span className="font-serif text-lg font-semibold text-ink">{now.toFixed(2)}</span>
            </>
          ) : (
            <span className="font-serif text-lg font-semibold text-ink">{now.toFixed(2)}</span>
          )}
        </span>
      </div>

      <div className="mt-4">
        <p className="mb-1 flex flex-wrap items-baseline gap-x-2 text-sm text-ink">
          Feedback to teacher <InfoTip id="feedback" label="Feedback to teacher" />
          {req.feedbackRequired ? <span className="text-xs font-medium text-danger">Required: {req.feedbackWhy.join(', ')}</span> : <span className="text-xs text-muted">Optional</span>}
        </p>
        <p className="mb-1.5 text-xs text-muted">Be specific and kind — what to do differently. The teacher sees this.</p>
        {readOnly ? (
          <p className="rounded-[10px] border border-line bg-soft px-3 py-2.5 text-sm">{d.feedback || <span className="text-muted">No feedback</span>}</p>
        ) : (
          <TextArea
            id="field-feedback"
            label="Feedback to teacher"
            value={d.feedback}
            max={monitorConfig.textMax}
            invalid={req.feedbackRequired && !d.feedback.trim()}
            onChange={(t) => dispatch({ type: 'draft', patch: (x) => ({ ...x, feedback: t }) })}
          />
        )}
      </div>

      <div className="mt-2">
        <p className="mb-1 flex flex-wrap items-baseline gap-x-2 text-sm text-ink">
          <Icon name="lock" size={12} className="self-center text-muted" /> Private admin note{' '}
          <InfoTip id="adminNote" label="Private admin note" className="self-center" />
          {req.adminNoteRequired ? <span className="text-xs font-medium text-danger">Required: red flag confirmed</span> : <span className="text-xs text-muted">Optional</span>}
        </p>
        <p className="mb-1.5 text-xs text-muted">Hidden from the teacher.</p>
        {readOnly ? (
          <p className="rounded-[10px] border border-line bg-soft px-3 py-2.5 text-sm">{d.adminNote || <span className="text-muted">No note</span>}</p>
        ) : (
          <TextArea
            id="field-admin-note"
            label="Private admin note"
            value={d.adminNote}
            max={monitorConfig.textMax}
            invalid={req.adminNoteRequired && !d.adminNote.trim()}
            onChange={(t) => dispatch({ type: 'draft', patch: (x) => ({ ...x, adminNote: t }) })}
          />
        )}
      </div>
    </SectionCard>
  );
}

export function ReviewForm() {
  const { req } = useReview();
  return (
    <div className="grid gap-4">
      {req.showDecisions ? <SectionDecisions /> : null}
      <SectionObservation />
      <SectionOutcome />
    </div>
  );
}
