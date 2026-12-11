'use client';

import type { MouseEvent } from 'react';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { gaps, scoringConfig, type NetworkSample, type Session, type Span } from '@/lib/report';
import { clockAt } from '@/lib/report/time';

export interface TimelineMarker {
  id?: string;
  at: number;
  icon: IconName;
  title: string;
  tone: 'danger' | 'warning' | 'neutral';
  /** Monitor view: the ±1 min window around it has been played. */
  watched?: boolean;
  /** Changes when the player seeks to this marker, to replay the pulse. */
  pulseKey?: number;
}

/**
 * Optional monitor extras. Without them the timeline renders exactly as on
 * the teacher report (2 lanes, tap a dot for details).
 */
export interface MonitorTimelineProps {
  /** Flags, disputes and signals, drawn on their own clickable lane. */
  markers: TimelineMarker[];
  onMarker: (m: TimelineMarker) => void;
  /** Parts of the class already played (live or recording). */
  watched: Span[];
  playhead: number | null;
  /** Click anywhere on the lanes to seek (recording only). */
  onSeek?: (minute: number) => void;
  /** Live classes: everything after this minute hasn't happened yet. */
  liveEdge?: number | null;
  /** Times are shown in this timezone (the monitor's). */
  timezone: string;
}

const quality = { good: 'bg-success', fair: 'bg-warn', poor: 'bg-danger' };
const toneBg = { danger: 'bg-danger text-white', warning: 'bg-warn text-white', neutral: 'bg-ink text-white' };

/** Visual 2-lane timeline: when the teacher and student were connected, and what happened. */
export function ClassTimeline({ session, monitor }: { session: Session; monitor?: MonitorTimelineProps }) {
  const { teacher, student } = session.connections;
  const dur = session.schedule.durationMin;
  const tz = monitor?.timezone ?? session.teacher.timezone;
  const all = [...teacher, ...student];
  const start = Math.floor(Math.min(-6, ...all.map((s) => s.from)) - 1);
  const end = Math.ceil(Math.max(dur + 1, ...all.map((s) => s.to)));
  const span = end - start;
  const pct = (m: number) => `${((m - start) / span) * 100}%`;
  const width = (a: number, b: number) => `${((Math.max(a, b) - a) / span) * 100}%`;
  const at = (m: number) => clockAt(session.schedule.startAt, m, tz);
  const t = scoringConfig.teaching;
  const you = monitor ? 'The teacher' : 'You';
  const yourSide = monitor ? "the teacher's side" : 'your side';
  // Keep tooltips near either end of the bar on screen.
  const edgeAlign = (m: number) => {
    const f = (m - start) / span;
    return f > 0.65 ? 'end' : f < 0.3 ? 'start' : 'center';
  };

  const leaveMarkers = (spans: Span[], who: string): TimelineMarker[] =>
    gaps(spans).map((g) => ({
      at: g.at,
      icon: 'phoneOff',
      tone: 'warning',
      title: `${who} left at ${at(g.at)} and came back at ${at(g.at + g.minutes)} (${Math.round(g.minutes)} min)`,
    }));

  const teacherMarkers: TimelineMarker[] = monitor
    ? leaveMarkers(teacher, you)
    : [
        ...leaveMarkers(teacher, you),
        ...session.noise.map((n) => ({
          at: n.from,
          icon: 'volume' as const,
          tone: 'danger' as const,
          title: `Background noise on ${yourSide}, ${at(n.from)} to ${at(n.to)} (${Math.round(n.to - n.from)} min)`,
        })),
        ...session.silences
          .filter((s) => s.minutes > t.silenceMin)
          .map((s) => ({
            at: s.at,
            icon: 'pause' as const,
            tone: 'danger' as const,
            title: `${s.minutes}-min silence from ${at(s.at)}`,
          })),
        ...session.tabLeaves.map((x) => ({
          at: x.at,
          icon: 'tab' as const,
          tone: 'neutral' as const,
          title: `You left the class tab at ${at(x.at)}`,
        })),
        ...session.tiredSigns.map((x) => ({
          at: x.at,
          icon: 'moon' as const,
          tone: 'danger' as const,
          title: `Sign of tiredness at ${at(x.at)}`,
        })),
      ];

  const ticks: number[] = [];
  for (let m = Math.ceil(start / 5) * 5; m <= end; m += 5) ticks.push(m);

  const seekFromClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!monitor?.onSeek) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const minute = start + ((e.clientX - rect.left) / rect.width) * span;
    monitor.onSeek(Math.max(0, Math.min(dur, minute)));
  };

  const dot = (m: TimelineMarker, i: number, clickable: boolean) => (
    <span key={m.id ?? `m${i}`} className="absolute -top-2.5 z-10 -translate-x-1/2" style={{ left: pct(m.at) }}>
      <Tooltip
        content={m.title}
        label={clickable ? `${m.title}. Play this moment` : m.title}
        align={edgeAlign(m.at)}
        onActivate={clickable ? () => monitor?.onMarker(m) : undefined}
      >
        <span
          key={m.pulseKey}
          className={cn(
            'relative flex h-6 w-6 items-center justify-center rounded-full border-2 border-card shadow-sm transition hover:scale-110',
            toneBg[m.tone],
            m.pulseKey ? 'marker-pulse' : '',
          )}
        >
          <Icon name={m.icon} size={12} />
          {m.watched ? (
            <span className="absolute -bottom-1.5 -right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-card bg-success text-white">
              <Icon name="check" size={8} strokeWidth={4} />
            </span>
          ) : null}
        </span>
      </Tooltip>
    </span>
  );

  // Called as a function (not a component) so tooltips keep state across renders.
  const Lane = ({ label, spans, net, markers }: { label: string; spans: Span[]; net: NetworkSample[]; markers: TimelineMarker[] }) => (
    <div className="flex items-center gap-3">
      <span className="w-14 shrink-0 text-xs font-medium text-muted sm:w-16">{label}</span>
      <div className="relative h-9 flex-1 rounded-lg bg-soft">
        {spans.length === 0 ? (
          <span className="absolute inset-0 flex items-center justify-center text-xs text-muted">Didn&apos;t join</span>
        ) : null}
        {spans.map((s, i) => (
          <span
            key={`s${i}`}
            className="absolute top-2 h-5 rounded-md bg-success/80"
            style={{ left: pct(s.from), width: width(s.from, s.to) }}
          />
        ))}
        {net
          .filter((n) => n.quality !== 'good')
          .map((n, i) => (
            <span
              key={`n${i}`}
              className={cn('absolute top-2 h-5', quality[n.quality])}
              style={{ left: pct(n.from), width: width(n.from, n.to) }}
            />
          ))}
        {markers.map((m, i) => dot(m, i, false))}
      </div>
    </div>
  );

  const liveEdge = monitor?.liveEdge ?? null;

  return (
    <div role="group" aria-label="Class timeline">
      <div className="flex items-end gap-3">
        <span className="w-14 shrink-0 sm:w-16" />
        <div className="relative h-6 flex-1">
          <span
            className="absolute bottom-0 whitespace-nowrap text-[11px] font-medium text-success"
            style={{ left: pct(-5) }}
          >
            5 min early
          </span>
        </div>
      </div>
      <div className={cn('relative mt-1 flex flex-col gap-4 pt-2', monitor?.onSeek && 'cursor-pointer')} onClick={seekFromClick}>
        {/* Early zone, schedule lines, watched shading and playhead span every lane. */}
        <div className="pointer-events-none absolute inset-y-0 left-[4.25rem] right-0 sm:left-[4.75rem]" aria-hidden>
          <span className="absolute inset-y-0 bg-success/10" style={{ left: pct(-5), width: width(-5, 0) }} />
          {monitor?.watched.map((w, i) => (
            <span
              key={`w${i}`}
              className="absolute inset-y-0 bg-accent/12 transition-[width] duration-200"
              style={{ left: pct(w.from), width: width(w.from, w.to) }}
            />
          ))}
          {liveEdge !== null ? (
            <span
              className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(19_35_58/0.05)_6px_12px)]"
              style={{ left: pct(liveEdge), width: width(liveEdge, end) }}
            />
          ) : null}
          <span className="absolute inset-y-0 w-px bg-ink/60" style={{ left: pct(0) }} />
          <span className="absolute inset-y-0 w-px border-l border-dashed border-ink/40" style={{ left: pct(dur) }} />
          {monitor?.playhead !== null && monitor?.playhead !== undefined ? (
            <span className="absolute -inset-y-1 w-0.5 rounded-full bg-accent" style={{ left: pct(monitor.playhead) }}>
              <span className="absolute -top-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-accent" />
            </span>
          ) : null}
        </div>
        {monitor ? (
          <div className="flex items-center gap-3">
            <span className="w-14 shrink-0 text-xs font-medium text-muted sm:w-16">Flags</span>
            <div className="relative h-7 flex-1">
              <span className="absolute inset-x-0 top-1/2 h-px bg-line-strong" />
              <span className="absolute inset-x-0 top-1.5">{monitor.markers.map((m, i) => dot(m, i, true))}</span>
            </div>
          </div>
        ) : null}
        {Lane({ label: monitor ? 'Teacher' : 'You', spans: teacher, net: session.network.teacher, markers: teacherMarkers })}
        {Lane({ label: 'Student', spans: student, net: session.network.student, markers: leaveMarkers(student, 'The student') })}
      </div>
      <div className="mt-2 flex gap-3">
        <span className="w-14 shrink-0 sm:w-16" />
        <div className="relative h-5 flex-1 text-[11px] text-muted" aria-hidden>
          {ticks.map((m, i) => (
            <span
              key={m}
              className={cn('absolute -translate-x-1/2 tabular-nums', i % 2 === 1 && 'hidden sm:inline', m === 0 && 'font-semibold text-ink')}
              style={{ left: pct(m) }}
            >
              {at(m).replace(/\s?[AP]M$/, '')}
            </span>
          ))}
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted" aria-label="Legend">
        <li className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-success/80" /> Good connection</li>
        <li className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-warn" /> Unsteady</li>
        <li className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-danger" /> Poor</li>
        {monitor ? (
          <>
            <li className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-accent/25" /> Watched</li>
            <li className="flex items-center gap-1.5"><Icon name="info" size={12} /> Click a flag to play that moment</li>
          </>
        ) : (
          <>
            <li className="flex items-center gap-1.5"><span className="h-3 w-px bg-ink/60" /> Start time</li>
            <li className="flex items-center gap-1.5"><Icon name="info" size={12} /> Tap a dot for details</li>
          </>
        )}
      </ul>
    </div>
  );
}
