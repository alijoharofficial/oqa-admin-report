import type { NetworkSample, Span } from './types';

/** Facts derived from raw meeting data. Pure helpers, no config. */

export function firstJoin(spans: Span[]): number | null {
  return spans.length ? Math.min(...spans.map((s) => s.from)) : null;
}

export function lastLeave(spans: Span[]): number | null {
  return spans.length ? Math.max(...spans.map((s) => s.to)) : null;
}

/** Gaps between connected periods (a leave followed by a rejoin). */
export function gaps(spans: Span[]): { at: number; minutes: number }[] {
  const sorted = [...spans].sort((a, b) => a.from - b.from);
  const out: { at: number; minutes: number }[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const next = sorted[i]!;
    if (next.from > prev.to) out.push({ at: prev.to, minutes: next.from - prev.to });
  }
  return out;
}

export function totalMinutes(spans: Span[]): number {
  return spans.reduce((sum, s) => sum + Math.max(0, s.to - s.from), 0);
}

/** Minutes both sides were connected, optionally clipped to a window. */
export function overlapMinutes(a: Span[], b: Span[], window?: Span): number {
  let total = 0;
  for (const x of a) {
    for (const y of b) {
      let from = Math.max(x.from, y.from);
      let to = Math.min(x.to, y.to);
      if (window) {
        from = Math.max(from, window.from);
        to = Math.min(to, window.to);
      }
      if (to > from) total += to - from;
    }
  }
  return total;
}

export function poorMinutes(samples: NetworkSample[]): number {
  return totalMinutes(samples.filter((s) => s.quality === 'poor'));
}

/** Each poor segment counts as one drop. */
export function drops(samples: NetworkSample[]): number {
  return samples.filter((s) => s.quality === 'poor').length;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
