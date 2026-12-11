'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Tooltip on hover, keyboard focus or tap. The trigger is a real button so it
 * is reachable by keyboard; the text is linked with aria-describedby.
 */
export function Tooltip({
  content,
  children,
  label,
  className,
  side = 'top',
  align = 'center',
  onActivate,
  buttonClassName,
  wide = false,
  autoFlip = false,
}: {
  content: ReactNode;
  children: ReactNode;
  /** Accessible name for the trigger when children are only an icon. */
  label?: string;
  className?: string;
  side?: 'top' | 'bottom';
  /** Use 'end' for triggers near the right edge so the tip stays on screen. */
  align?: 'center' | 'start' | 'end';
  /** Extra action on click (e.g. seek the player to a timeline marker). */
  onActivate?: () => void;
  buttonClassName?: string;
  /** About 280px wide instead of 256px (help popovers with several lines). */
  wide?: boolean;
  /** Flip above / align to the other edge when the popover would be cut off. */
  autoFlip?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState({ side, align });

  // Measure once open and flip if the popover runs past the viewport or a
  // scrolling/clipping container (e.g. the sticky review form column).
  useLayoutEffect(() => {
    if (!autoFlip) return;
    if (!open) {
      setPlace({ side, align });
      return;
    }
    const tip = tipRef.current;
    const trigger = ref.current;
    if (!tip || !trigger) return;
    let box = { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight };
    for (let el = trigger.parentElement; el && el !== document.body; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (/(auto|hidden|scroll|clip)/.test(cs.overflowX + cs.overflowY)) {
        const r = el.getBoundingClientRect();
        box = { top: Math.max(box.top, r.top), left: Math.max(box.left, r.left), right: Math.min(box.right, r.right), bottom: Math.min(box.bottom, r.bottom) };
      }
    }
    const t = trigger.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const gap = 8;
    const fitsBelow = t.bottom + gap + h <= box.bottom;
    const fitsAbove = t.top - gap - h >= box.top;
    const nextSide = side === 'bottom' ? (fitsBelow || !fitsAbove ? 'bottom' : 'top') : fitsAbove || !fitsBelow ? 'top' : 'bottom';
    const lefts = { start: t.left, center: t.left + t.width / 2 - w / 2, end: t.right - w };
    const fits = (a: 'start' | 'center' | 'end') => lefts[a] >= box.left && lefts[a] + w <= box.right;
    const nextAlign = fits(align) ? align : (['start', 'center', 'end'] as const).find(fits) ?? (lefts.start + w > box.right ? 'end' : 'start');
    setPlace({ side: nextSide, align: nextAlign });
  }, [open, autoFlip, side, align]);
  const curSide = autoFlip ? place.side : side;
  const curAlign = autoFlip ? place.align : align;

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <span
      ref={ref}
      className={cn('relative inline-flex', className)}
      // Hover only for a real mouse; touch screens open on tap and close on an outside tap.
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => {
          // A tap fires hover and focus first, so toggling here would close it
          // straight away on touch screens. Open it; outside click and Esc close it.
          if (onActivate) onActivate();
          else setOpen(true);
        }}
        className={cn('inline-flex items-center rounded-md', buttonClassName)}
      >
        {children}
      </button>
      <span
        ref={tipRef}
        id={id}
        role="tooltip"
        className={cn(
          'pointer-events-none absolute z-40 w-max rounded-lg bg-ink px-2.5 py-1.5 text-xs font-normal leading-snug text-white shadow-pop',
          wide ? 'max-w-[min(17.5rem,calc(100vw-2rem))]' : 'max-w-[16rem]',
          curSide === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
          curAlign === 'end' ? 'right-0' : curAlign === 'start' ? 'left-0' : 'left-1/2 -translate-x-1/2',
          open ? 'tooltip-in' : 'hidden',
        )}
      >
        {content}
      </span>
    </span>
  );
}
