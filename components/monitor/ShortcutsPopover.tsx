'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { cn } from '@/lib/cn';

export const shortcuts: [string[], string][] = [
  [['J'], 'Next flagged moment'],
  [['K'], 'Previous flagged moment'],
  [['Space'], 'Play / pause'],
  [['1', '–', '5'], 'Rate the focused line'],
  [['N'], 'Next class'],
  [['Ctrl', 'Enter'], 'Submit review'],
  [['?'], 'Show these shortcuts'],
];

export const OPEN_SHORTCUTS_EVENT = 'monitor:shortcuts';

/** Small "?" popover listing keyboard shortcuts. Also opens with the ? key. */
export function ShortcutsPopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const toggle = () => setOpen((v) => !v);
    window.addEventListener(OPEN_SHORTCUTS_EVENT, toggle);
    return () => window.removeEventListener(OPEN_SHORTCUTS_EVENT, toggle);
  }, []);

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
    <span ref={ref} className="relative hidden md:inline-flex">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="shortcuts-pop"
        aria-label="Keyboard shortcuts"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink transition hover:bg-soft"
      >
        <Icon name="keyboard" size={18} />
      </button>
      <div
        id="shortcuts-pop"
        role="dialog"
        aria-label="Keyboard shortcuts"
        className={cn('absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-line bg-card p-3 shadow-pop', open ? 'tooltip-in' : 'hidden')}
      >
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Keyboard shortcuts</p>
        <dl className="grid gap-1.5 text-sm">
          {shortcuts.map(([keys, what]) => (
            <div key={what} className="flex items-center justify-between gap-3">
              <dt className="text-ink">{what}</dt>
              <dd className="flex shrink-0 items-center gap-1">
                {keys.map((k, i) =>
                  k === '–' ? (
                    <span key={i} className="text-muted">–</span>
                  ) : (
                    <kbd key={i} className="rounded-md border border-line-strong bg-soft px-1.5 py-0.5 font-sans text-[11px] font-semibold text-ink">
                      {k}
                    </kbd>
                  ),
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </span>
  );
}
