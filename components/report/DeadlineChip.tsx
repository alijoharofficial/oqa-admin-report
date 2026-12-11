'use client';

import { useEffect, useState } from 'react';
import { Chip } from '@/components/ui/Chip';
import { countdown } from '@/lib/report/time';

/** Live clock aligned to the server's "now" (keeps mock deadlines consistent). */
export function useServerNow(serverNow: string, tickMs = 15_000): number {
  const server = new Date(serverNow).getTime();
  const [now, setNow] = useState(server);
  useEffect(() => {
    const offset = server - Date.now();
    const tick = () => setNow(Date.now() + offset);
    tick();
    const id = window.setInterval(tick, tickMs);
    return () => window.clearInterval(id);
  }, [server, tickMs]);
  return now;
}

/** "Submit within 1h 42m": amber under 30 min, red under 10 min. */
export function DeadlineChip({ deadlineAt, now }: { deadlineAt: string; now: number }) {
  const left = new Date(deadlineAt).getTime() - now;
  if (left <= 0)
    return (
      <Chip tone="danger" icon="clock">
        Deadline passed
      </Chip>
    );
  const mins = left / 60_000;
  const tone = mins < 10 ? 'danger' : mins < 30 ? 'warning' : 'neutral';
  return (
    <span role="timer" aria-live="off" aria-label={`Submit within ${countdown(left)}`}>
      <Chip tone={tone} icon="clock">
        Submit within {countdown(left)}
      </Chip>
    </span>
  );
}
