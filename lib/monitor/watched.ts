import type { Span } from '@/lib/report/types';

/** Merges a played interval into a sorted, non-overlapping list. */
export function addWatched(list: Span[], from: number, to: number): Span[] {
  if (!(to > from)) return list;
  const all = [...list, { from, to }].sort((a, b) => a.from - b.from);
  const out: Span[] = [];
  for (const s of all) {
    const last = out[out.length - 1];
    // Treat tiny gaps (< 1 s) from frame timing as continuous.
    if (last && s.from <= last.to + 1 / 60) last.to = Math.max(last.to, s.to);
    else out.push({ ...s });
  }
  return out;
}

/** Minutes of `window` covered by the watched list. */
export function coveredMinutes(list: Span[], window: Span): number {
  let total = 0;
  for (const s of list) {
    const a = Math.max(s.from, window.from);
    const b = Math.min(s.to, window.to);
    if (b > a) total += b - a;
  }
  return total;
}

/**
 * True once the whole window (clipped to the class) has been played. Allows 1 s of slack.
 * `before` defaults to `radius` (a symmetric ±window).
 */
export function windowWatched(list: Span[], at: number, radius: number, bounds: Span, before: number = radius): boolean {
  const w = { from: Math.max(bounds.from, at - before), to: Math.min(bounds.to, at + radius) };
  if (w.to <= w.from) return true;
  return coveredMinutes(list, w) >= w.to - w.from - 1 / 60;
}
