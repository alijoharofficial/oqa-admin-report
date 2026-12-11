'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { ReviewProvider, useReview } from '@/components/monitor/ReviewContext';
import { emptyDraft, monitorConfig } from '@/lib/monitor';
import type { MonitorSession } from '@/lib/monitor/types';
import type { ClassDetail } from '@/lib/data/adminApi';

/**
 * Read-only class context for the admin: wraps the monitor page's
 * ReviewProvider (with the monitor's submitted review, or an empty one) so
 * the same PlayerCard, timeline and evidence tabs can be reused as they are.
 */
export function ClassEvidence({ detail, now, seekTo, children }: { detail: ClassDetail; now: number; seekTo?: { minute: number; pulse?: string } | null; children: ReactNode }) {
  const c = detail.cls;
  const ms: MonitorSession = {
    ...c.ms,
    audit: c.audit?.result ?? null,
    submitted: c.review.submitted ?? {
      draft: emptyDraft(),
      observation: { watched: [], liveJoinedAt: null, liveMinutes: 0, lastPlayedAt: null },
      submittedAt: now,
    },
  };
  return (
    <ReviewProvider ms={ms} now={now} profile={detail.adminProfile} classConfig={detail.version.config.scoring} playbackRate={1}>
      {seekTo ? <AutoSeek minute={seekTo.minute} pulse={seekTo.pulse} /> : null}
      {children}
    </ReviewProvider>
  );
}

/** Jumps the recording to a moment once (e.g. the red flag), starting a few seconds before it. */
function AutoSeek({ minute, pulse }: { minute: number; pulse?: string }) {
  const { dispatch } = useReview();
  const done = useRef<string | null>(null);
  useEffect(() => {
    const key = `${minute}-${pulse}`;
    if (done.current === key) return;
    done.current = key;
    dispatch({ type: 'seek', minute: minute - monitorConfig.seekLeadMin, pulse });
  }, [minute, pulse, dispatch]);
  return null;
}

/** A button that jumps the shared player to a class minute (inside ClassEvidence). */
export function JumpTo({ minute, label, pulse }: { minute: number; label: string; pulse?: string }) {
  const { dispatch } = useReview();
  return (
    <button
      type="button"
      onClick={() => {
        dispatch({ type: 'seek', minute: minute - monitorConfig.seekLeadMin, pulse });
        dispatch({ type: 'play', playing: true });
        document.getElementById('admin-player')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }}
      className="inline-flex items-center gap-1 rounded-full px-1.5 text-xs font-medium text-accent transition hover:bg-accent-soft"
    >
      {label}
    </button>
  );
}
