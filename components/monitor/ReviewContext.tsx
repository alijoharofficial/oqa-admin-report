'use client';

import { createContext, useContext, useEffect, useMemo, useReducer, useRef, type Dispatch, type ReactNode } from 'react';
import {
  addWatched,
  calculateMonitorReviewScore,
  calculateReviewedScore,
  emptyDraft,
  loadDraft,
  monitorConfig,
  observationStatus,
  reviewQualityWarnings,
  reviewRequirements,
  reviewScoreInput,
  reviewTodos,
  saveDraft,
  teacherProvisionalScore,
  type MonitorProfile,
  type MonitorSession,
  type Observation,
  type ObservationStatus,
  type QualityWarningId,
  type RatingId,
  type ReviewDraft,
  type ReviewRequirements,
  type ReviewScoreResult,
  type TodoItem,
} from '@/lib/monitor';
import type { ScoringConfig } from '@/lib/report/config';
import type { ScoreResult } from '@/lib/report/types';

const MIN = 60_000;

export interface Playback {
  /** Class minute under the playhead. */
  position: number;
  playing: boolean;
  speed: number;
  /** Watching the live class right now. */
  liveWatching: boolean;
}

export interface ReviewState {
  ms: MonitorSession;
  draft: ReviewDraft;
  obs: Observation;
  playback: Playback;
  submittedAt: number | null;
  /** Re-keys a timeline marker so it pulses after a seek. */
  pulse: { id: string; key: number } | null;
  focusedRating: RatingId | null;
  /** Bumps when a draft is restored, so section animations don't replay as "just completed". */
  restoredKey: number;
}

type Action =
  | { type: 'draft'; patch: (d: ReviewDraft) => ReviewDraft }
  | { type: 'restore'; draft: ReviewDraft; obs: Observation }
  | { type: 'play'; playing: boolean }
  | { type: 'speed'; speed: number }
  | { type: 'seek'; minute: number; pulse?: string }
  | { type: 'tick'; minutes: number; now: number }
  | { type: 'joinLive'; now: number; minute: number }
  | { type: 'leaveLive' }
  | { type: 'liveTick'; minute: number; now: number }
  | { type: 'classEnded' }
  | { type: 'focusRating'; id: RatingId | null }
  | { type: 'submit'; now: number };

function reducer(s: ReviewState, a: Action): ReviewState {
  const dur = s.ms.session.schedule.durationMin;
  switch (a.type) {
    case 'draft':
      return s.submittedAt ? s : { ...s, draft: a.patch(s.draft) };
    case 'restore':
      return { ...s, draft: a.draft, obs: a.obs, restoredKey: s.restoredKey + 1 };
    case 'play': {
      if (s.ms.classState === 'live') return s;
      const restart = a.playing && s.playback.position >= dur - 0.01;
      return { ...s, playback: { ...s.playback, playing: a.playing, position: restart ? 0 : s.playback.position } };
    }
    case 'speed':
      return { ...s, playback: { ...s.playback, speed: a.speed } };
    case 'seek':
      if (s.ms.classState === 'live') return s;
      return {
        ...s,
        playback: { ...s.playback, position: Math.max(0, Math.min(dur, a.minute)) },
        pulse: a.pulse ? { id: a.pulse, key: Date.now() } : s.pulse,
      };
    case 'tick': {
      if (!s.playback.playing) return s;
      const from = s.playback.position;
      const to = Math.min(dur, from + a.minutes);
      return {
        ...s,
        playback: { ...s.playback, position: to, playing: to < dur },
        obs: { ...s.obs, watched: addWatched(s.obs.watched, from, to), lastPlayedAt: a.now },
      };
    }
    case 'joinLive':
      return {
        ...s,
        playback: { ...s.playback, liveWatching: true, position: a.minute },
        obs: { ...s.obs, liveJoinedAt: s.obs.liveJoinedAt ?? a.now, lastPlayedAt: a.now },
      };
    case 'leaveLive':
      return { ...s, playback: { ...s.playback, liveWatching: false } };
    case 'liveTick': {
      const minute = Math.min(dur, a.minute);
      if (!s.playback.liveWatching) return { ...s, playback: { ...s.playback, position: minute } };
      const from = s.playback.position;
      const delta = Math.max(0, minute - from);
      return {
        ...s,
        playback: { ...s.playback, position: minute },
        obs: {
          ...s.obs,
          watched: addWatched(s.obs.watched, from, minute),
          liveMinutes: s.obs.liveMinutes + delta,
          lastPlayedAt: a.now,
        },
      };
    }
    case 'classEnded':
      return {
        ...s,
        ms: { ...s.ms, classState: 'ended' },
        playback: { ...s.playback, liveWatching: false, playing: false, position: 0 },
      };
    case 'focusRating':
      return { ...s, focusedRating: a.id };
    case 'submit':
      return { ...s, submittedAt: a.now, playback: { ...s.playback, playing: false, liveWatching: false } };
  }
}

export interface ReviewContextValue {
  state: ReviewState;
  dispatch: Dispatch<Action>;
  now: number;
  readOnly: boolean;
  profile: MonitorProfile;
  classConfig: ScoringConfig;
  /** ms the class ends. */
  classStart: number;
  classEnd: number;
  /** Teacher's provisional score, as their page showed it. */
  teacherScore: ScoreResult;
  /** With the monitor's decisions applied. */
  reviewedScore: ScoreResult;
  observation: ObservationStatus;
  req: ReviewRequirements;
  reviewScore: ReviewScoreResult;
  /** "Before you submit" items; never affect the score. */
  todos: TodoItem[];
  warnings: QualityWarningId[];
  /** Live classes: the current class minute. */
  liveMinute: number | null;
}

const Ctx = createContext<ReviewContextValue | null>(null);

function initialState(ms: MonitorSession): ReviewState {
  const saved = ms.submitted;
  return {
    ms,
    draft: saved?.draft ?? emptyDraft(),
    obs: saved?.observation ?? { watched: [], liveJoinedAt: null, liveMinutes: 0, lastPlayedAt: null },
    playback: { position: 0, playing: false, speed: 1, liveWatching: false },
    submittedAt: saved?.submittedAt ?? null,
    pulse: null,
    focusedRating: null,
    restoredKey: 0,
  };
}

export function ReviewProvider({
  ms,
  now,
  profile,
  classConfig,
  playbackRate,
  onStateChange,
  children,
}: {
  ms: MonitorSession;
  now: number;
  profile: MonitorProfile;
  classConfig: ScoringConfig;
  /** Dev fast-forward multiplier for playback. */
  playbackRate: number;
  onStateChange?: (s: ReviewState) => void;
  children: ReactNode;
}) {
  const [state, dispatch] = useReducer(reducer, ms, initialState);

  // Restore an autosaved draft for this class (client only, after hydration).
  useEffect(() => {
    if (ms.submitted) return;
    const saved = loadDraft(window.localStorage, ms.id);
    if (saved) dispatch({ type: 'restore', draft: saved.draft, obs: saved.observation });
  }, [ms]);

  // Autosave (debounced) and flush on unmount.
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    onStateChange?.(state);
  });
  useEffect(() => {
    if (state.submittedAt || ms.submitted) return;
    const t = window.setTimeout(() => {
      saveDraft(window.localStorage, ms.id, { draft: state.draft, observation: state.obs, savedAt: Date.now() });
    }, 600);
    return () => window.clearTimeout(t);
  }, [state.draft, state.obs, state.submittedAt, ms]);
  useEffect(
    () => () => {
      const s = latest.current;
      if (!s.submittedAt && !s.ms.submitted)
        saveDraft(window.localStorage, s.ms.id, { draft: s.draft, observation: s.obs, savedAt: Date.now() });
    },
    [],
  );

  // Recording playback clock.
  const rateRef = useRef(playbackRate);
  rateRef.current = playbackRate;
  useEffect(() => {
    if (!state.playback.playing) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const t = performance.now();
      const minutes = ((t - last) / MIN) * state.playback.speed * rateRef.current;
      last = t;
      dispatch({ type: 'tick', minutes, now: Date.now() });
    }, 100);
    return () => window.clearInterval(id);
  }, [state.playback.playing, state.playback.speed]);

  const classStart = new Date(ms.session.schedule.startAt).getTime();
  const dur = ms.session.schedule.durationMin;
  const classEnd = classStart + dur * MIN;
  const live = state.ms.classState === 'live';
  const liveMinute = live ? Math.max(0, (now - classStart) / MIN) : null;

  // Live clock: follow the class, and switch to the recording when it ends.
  useEffect(() => {
    if (liveMinute === null) return;
    if (liveMinute >= dur) {
      dispatch({ type: 'liveTick', minute: dur, now });
      dispatch({ type: 'classEnded' });
    } else dispatch({ type: 'liveTick', minute: liveMinute, now });
  }, [liveMinute, dur, now]);

  const value = useMemo<ReviewContextValue>(() => {
    const report = state.ms.teacherReport;
    const teacherScore = teacherProvisionalScore(state.ms.session, report, classConfig);
    const reviewedScore = calculateReviewedScore(state.ms.session, report, state.draft, classConfig);
    const observation = observationStatus(state.ms, state.obs, teacherScore);
    const req = reviewRequirements(state.ms, state.draft, observation, monitorConfig, classConfig);
    const submittedAt = state.submittedAt ?? now;
    const reviewScore = calculateMonitorReviewScore(
      reviewScoreInput(state.ms, state.draft, state.obs, submittedAt),
      { classEndAt: classEnd },
    );
    const todos = reviewTodos(state.ms, state.draft, req);
    const items = req.items;
    const changeDecisions = [
      ...(items.attendance ? [state.draft.attendance.verdict] : []),
      ...items.lessons.map((w) => state.draft.lessons[w]?.verdict),
      ...items.disputes.map((id) => state.draft.disputes[id]?.verdict),
    ];
    const warnings = reviewQualityWarnings(
      {
        submittedAt,
        // Still watching: not a "quick" review yet.
        lastPlayedAt: state.playback.playing || state.playback.liveWatching ? null : state.obs.lastPlayedAt,
        teacherChangesTotal: changeDecisions.filter(Boolean).length,
        teacherChangesApproved: changeDecisions.filter((v) => v === 'approve').length,
      },
      profile.recentReviews,
    );
    return {
      state,
      dispatch,
      now,
      readOnly: !!state.submittedAt,
      profile,
      classConfig,
      classStart,
      classEnd,
      teacherScore,
      reviewedScore,
      observation,
      req,
      reviewScore,
      todos,
      warnings,
      liveMinute,
    };
  }, [state, now, profile, classConfig, classStart, classEnd, liveMinute]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useReview(): ReviewContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useReview must be used inside ReviewProvider');
  return v;
}

export type { Action as ReviewAction };
