'use client';

import { useMemo } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ClassTimeline, type TimelineMarker } from '@/components/report/ClassTimeline';
import { cn } from '@/lib/cn';
import { monitorConfig, type Moment } from '@/lib/monitor';
import type { NetworkSample, Session, Span } from '@/lib/report/types';
import { InfoTip } from './InfoTip';
import { useReview } from './ReviewContext';

const MIN = 60_000;

/** "12:40" for a class minute. */
export function mmss(minute: number): string {
  const total = Math.max(0, Math.round(minute * 60));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function usePlayer() {
  const { state, dispatch, observation } = useReview();
  const live = state.ms.classState === 'live';
  const required = observation.moments.filter((m) => m.required);
  const seekTo = (m: Pick<Moment, 'at' | 'id'>) => {
    if (live) return;
    dispatch({ type: 'seek', minute: m.at - monitorConfig.seekLeadMin, pulse: m.id });
    dispatch({ type: 'play', playing: true });
  };
  /** J/K: next or previous flagged moment (all moments if none are flagged). */
  const jump = (dir: 1 | -1) => {
    const list = required.length ? required : observation.moments;
    if (!list.length || live) return;
    const pos = state.playback.position + monitorConfig.seekLeadMin;
    const target =
      dir === 1 ? list.find((m) => m.at > pos + 0.05) ?? list[0] : [...list].reverse().find((m) => m.at < pos - 0.05) ?? list[list.length - 1];
    if (target) seekTo(target);
  };
  const togglePlay = () => {
    if (live) {
      dispatch(state.playback.liveWatching ? { type: 'leaveLive' } : { type: 'joinLive', now: Date.now(), minute: state.playback.position });
      return;
    }
    dispatch({ type: 'play', playing: !state.playback.playing });
  };
  return { seekTo, jump, togglePlay, live };
}

function clip<T extends Span>(spans: T[], edge: number): T[] {
  return spans.filter((s) => s.from < edge).map((s) => ({ ...s, to: Math.min(s.to, edge) }));
}

/** During a live class, only show what has happened so far. */
function sessionUpTo(s: Session, edge: number | null): Session {
  if (edge === null) return s;
  return {
    ...s,
    connections: { teacher: clip(s.connections.teacher, edge), student: clip(s.connections.student, edge) },
    network: {
      teacher: clip<NetworkSample>(s.network.teacher, edge),
      student: clip<NetworkSample>(s.network.student, edge),
    },
  };
}

const inSpans = (spans: Span[], m: number) => spans.some((s) => m >= s.from && m < s.to);

function Tile({ who, name, present, camera, talking }: { who: string; name: string; present: boolean; camera: boolean; talking: boolean }) {
  const initials = name
    .replace(/^(Ustadh|Ustadha)\s+/, '')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2);
  return (
    <div className={cn('relative flex flex-1 flex-col items-center justify-center rounded-xl bg-white/5 transition-opacity', !present && 'opacity-40')}>
      <span
        className={cn(
          'flex h-14 w-14 items-center justify-center rounded-full bg-white/10 font-serif text-xl font-semibold text-white sm:h-16 sm:w-16',
          talking && present && 'ring-2 ring-emerald-300/70 ring-offset-2 ring-offset-[#13233a]',
        )}
      >
        {initials}
      </span>
      <span className="mt-2 text-xs font-medium text-white/90">{name}</span>
      <span className="text-[11px] text-white/55">
        {who} · {present ? (camera ? 'Camera on' : 'Camera off') : 'Not in class'}
      </span>
    </div>
  );
}

function VideoSurface({ position, playing, live }: { position: number; playing: boolean; live: boolean }) {
  const { state } = useReview();
  const s = state.ms.session;
  const teacherIn = inSpans(s.connections.teacher, position);
  const studentIn = inSpans(s.connections.student, position);
  const noise = s.noise.some((n) => position >= n.from && position < n.to);
  const silence = s.silences.some((x) => position >= x.at && position < x.at + x.minutes);
  const flag = state.ms.redFlags.find((f) => Math.abs(f.at - position) <= monitorConfig.flagWindowMin);
  // Alternate who is "talking" every ~20 s of class time, for a bit of life.
  const talkingTeacher = playing && !silence && Math.floor(position * 3) % 2 === 0;

  return (
    <div className="relative flex aspect-video w-full flex-col overflow-hidden rounded-xl bg-[#13233a] p-3 sm:p-4" aria-hidden>
      <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide">
        {live ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-danger px-2 py-0.5 text-white">
            <span className="live-blink h-1.5 w-1.5 rounded-full bg-white" /> Live · silent observer
          </span>
        ) : (
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-white/80">Recording</span>
        )}
        <span className="tabular-nums text-white/70">{mmss(position)}</span>
      </div>
      <div className="flex min-h-0 flex-1 gap-2 sm:gap-3">
        <Tile who="Teacher" name={s.teacher.name} present={teacherIn} camera={s.cameraOn} talking={talkingTeacher} />
        <Tile who="Student" name={s.student.name} present={studentIn} camera={false} talking={playing && !silence && !talkingTeacher} />
      </div>
      <div className="mt-2 flex min-h-6 flex-wrap gap-1.5">
        {flag ? <span className="rounded-full bg-danger px-2 py-0.5 text-[11px] font-medium text-white">Red flag moment</span> : null}
        {noise ? <span className="rounded-full bg-warn px-2 py-0.5 text-[11px] font-medium text-white">Background noise</span> : null}
        {silence ? <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white">Silence</span> : null}
      </div>
    </div>
  );
}

export function PlayerCard({ devSpeeds }: { devSpeeds: boolean }) {
  const { state, dispatch, observation, profile, liveMinute, now } = useReview();
  const { seekTo, jump, togglePlay, live } = usePlayer();
  const s = state.ms.session;
  const dur = s.schedule.durationMin;
  const { position, playing, speed, liveWatching } = state.playback;
  const joined = state.obs.liveJoinedAt !== null;
  // Most recent live alert, if any.
  const alert = state.ms.liveAlerts[state.ms.liveAlerts.length - 1];
  const alertAgo = alert ? (now - new Date(alert.raisedAt).getTime()) / MIN : 0;
  const tz = profile.timezone;

  const markers: TimelineMarker[] = useMemo(
    () =>
      observation.moments.map((m) => ({
        id: m.id,
        at: m.at,
        icon: m.icon,
        title: `${m.label} · ${mmss(m.at)}`,
        tone: m.kind === 'red_flag' ? 'danger' : m.kind === 'dispute' || m.kind === 'live_alert' ? 'warning' : 'neutral',
        pulseKey: state.pulse?.id === m.id ? state.pulse.key : undefined,
      })),
    [observation.moments, state.pulse],
  );

  const speeds = [1, 1.25, 1.5, ...(devSpeeds ? [20] : [])];

  return (
    <section aria-labelledby="player-heading" className="rounded-card border border-line bg-card shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5">
        <h2 id="player-heading" className="flex items-center gap-1.5 font-serif text-lg font-semibold">
          {live ? 'Live class' : 'Recording'}
          <InfoTip id="recording" label="the recording and timeline" />
        </h2>
      </div>

      <div className="px-4 pt-3 sm:px-5">
        {live && !joined ? (
          <div className="relative flex aspect-video w-full flex-col items-center justify-center gap-4 overflow-hidden rounded-xl bg-[#13233a] p-6 text-center text-white">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-danger px-2.5 py-1 text-xs font-semibold uppercase tracking-wide">
              <span className="live-blink h-1.5 w-1.5 rounded-full bg-white" /> In progress · {Math.floor(liveMinute ?? 0)} min in
            </span>
            {alert ? (
              <p className="max-w-sm rounded-xl bg-warn/90 px-3 py-2 text-sm text-white">
                <span className="font-semibold">Live alert {Math.max(0, Math.round(alertAgo))} min ago:</span> {alert.reason}. Join within {monitorConfig.live.bands[0]!.maxMinutes} min.
              </p>
            ) : null}
            <Button variant="primary" className="h-12 px-6 text-base" onClick={() => dispatch({ type: 'joinLive', now: Date.now(), minute: liveMinute ?? 0 })} data-autofocus>
              <Icon name="eye" size={18} /> Join live as observer
            </Button>
            <InfoTip id="joinLive" label="Join live as observer" align="center" onDark className="-mt-2" />
            <p className="text-xs text-white/70">Silent: your camera and microphone stay off. The class can&apos;t see you.</p>
          </div>
        ) : (
          <VideoSurface position={position} playing={live ? liveWatching : playing} live={live} />
        )}

        {/* Controls */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {live ? (
            joined ? (
              <>
                <Button variant={liveWatching ? 'secondary' : 'primary'} size="sm" onClick={togglePlay}>
                  <Icon name={liveWatching ? 'pauseBars' : 'eye'} size={14} /> {liveWatching ? 'Stop watching' : 'Watch live again'}
                </Button>
                <span className="text-sm tabular-nums text-muted">
                  {mmss(liveMinute ?? 0)} / {mmss(dur)}
                </span>
                <span className="relative h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-soft" aria-hidden>
                  <span className="absolute inset-y-0 left-0 rounded-full bg-danger/70" style={{ width: `${((liveMinute ?? 0) / dur) * 100}%` }} />
                </span>
              </>
            ) : null
          ) : (
            <>
              <Button variant="primary" size="icon" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} className="h-10 w-10">
                <Icon name={playing ? 'pauseBars' : 'play'} size={16} />
              </Button>
              <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Back 10 seconds" onClick={() => dispatch({ type: 'seek', minute: position - 1 / 6 })}>
                <Icon name="back10" size={16} />
              </Button>
              <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Forward 10 seconds" onClick={() => dispatch({ type: 'seek', minute: position + 1 / 6 })}>
                <Icon name="fwd10" size={16} />
              </Button>
              <span className="w-24 text-sm tabular-nums text-ink">
                {mmss(position)} <span className="text-muted">/ {mmss(dur)}</span>
              </span>
              <input
                type="range"
                min={0}
                max={dur}
                step={1 / 60}
                value={position}
                onChange={(e) => dispatch({ type: 'seek', minute: Number(e.target.value) })}
                aria-label="Seek"
                aria-valuetext={`${mmss(position)} of ${mmss(dur)}`}
                className="h-1.5 min-w-24 flex-1 cursor-pointer accent-[var(--accent)]"
              />
              <div className="flex items-center gap-1 rounded-full bg-soft p-1" role="radiogroup" aria-label="Playback speed">
                {speeds.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    role="radio"
                    aria-checked={speed === sp}
                    onClick={() => dispatch({ type: 'speed', speed: sp })}
                    className={cn(
                      'rounded-full px-2 py-1 text-xs font-medium tabular-nums transition',
                      speed === sp ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink',
                      sp > 1.5 && 'border border-dashed border-ink/30',
                    )}
                    title={sp > 1.5 ? 'Dev only' : undefined}
                  >
                    {sp}×
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="mt-4 border-t border-line px-4 pb-4 pt-4 sm:px-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-ink">Timeline</p>
          {!live && observation.moments.length ? (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => jump(-1)} aria-label="Previous flagged moment (K)">
                <Icon name="chevronDown" size={14} className="rotate-90" /> Prev
              </Button>
              <Button variant="ghost" size="sm" onClick={() => jump(1)} aria-label="Next flagged moment (J)">
                Next flag <Icon name="chevronRight" size={14} />
              </Button>
            </div>
          ) : null}
        </div>
        <ClassTimeline
          session={sessionUpTo(s, live ? (liveMinute ?? 0) : null)}
          monitor={{
            markers,
            onMarker: (m) => seekTo({ at: m.at, id: m.id ?? '' }),
            watched: state.obs.watched,
            playhead: live ? (joined ? (liveMinute ?? 0) : null) : position,
            onSeek: live ? undefined : (minute) => dispatch({ type: 'seek', minute }),
            liveEdge: live ? (liveMinute ?? 0) : null,
            timezone: tz,
          }}
        />
        {live ? (
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <Icon name="info" size={12} />
            Flagged moments can be replayed from the recording once the class ends.
          </p>
        ) : null}
      </div>
    </section>
  );
}
