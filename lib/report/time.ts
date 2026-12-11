/** Display helpers. Times are shown in the teacher's timezone. */

const MS_MIN = 60_000;

export function clockAt(startAt: string, minute: number, tz: string): string {
  const d = new Date(new Date(startAt).getTime() + minute * MS_MIN);
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(d);
}

/** "3:00–3:30 PM" (drops the first AM/PM when both match). */
export function clockRange(startAt: string, durationMin: number, tz: string): string {
  const a = clockAt(startAt, 0, tz);
  const b = clockAt(startAt, durationMin, tz);
  const [aTime, aPeriod] = a.split(' ');
  const [, bPeriod] = b.split(' ');
  return aPeriod === bPeriod ? `${aTime}–${b}` : `${a}–${b}`;
}

export function dayLabel(startAt: string, tz: string): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz }).format(
    new Date(startAt),
  );
}

/** "1h 42m", "25m", "0m". */
export function countdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / MS_MIN));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** "min 14" style label for a class minute. */
export function minuteLabel(minute: number): string {
  if (minute < 0) return `${Math.round(-minute)} min before start`;
  return `minute ${Math.round(minute)}`;
}

export function formatPkr(n: number): string {
  return `${new Intl.NumberFormat('en-US').format(n)} PKR`;
}

export function signed(n: number, digits = 2): string {
  let s = Math.abs(n).toFixed(digits);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return n < 0 ? `−${s}` : n > 0 ? `+${s}` : '0';
}
