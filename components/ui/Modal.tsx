'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';
import { Icon } from './Icon';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** dialog = centred card (bottom sheet on phones); drawer = slides in from the right. */
  variant?: 'dialog' | 'drawer';
  /** full = full-screen dialog (admin class report, review form). For drawers: lg / xl are wider. */
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  /** Extra content in the header, before the close button. */
  headerExtra?: ReactNode;
}

const widths = { sm: 'sm:max-w-md', md: 'sm:max-w-xl', lg: 'sm:max-w-3xl', xl: 'sm:max-w-5xl', full: '' };
const drawerWidths = { sm: 'max-w-md', md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-6xl', full: 'max-w-none' };

/** Only the dialog opened last reacts to Escape / Tab (drawers and modals can stack). */
function isTopmost(el: HTMLElement | null): boolean {
  if (!el) return false;
  const all = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
  return all[all.length - 1] === el;
}

/**
 * Accessible modal/drawer: portal, focus trap, Escape to close,
 * focus returns to the trigger, background scroll locked.
 */
export function Modal({ open, onClose, title, description, children, footer, variant = 'dialog', size = 'md', headerExtra }: ModalProps) {
  const [mounted, setMounted] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const reduce = useReducedMotion();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = window.setTimeout(() => {
      const el = panel.current;
      if (!el) return;
      const auto = el.querySelector<HTMLElement>('[data-autofocus]');
      (auto ?? el.querySelector<HTMLElement>(FOCUSABLE) ?? el).focus();
    }, 20);

    const onKey = (e: KeyboardEvent) => {
      if (!isTopmost(panel.current)) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (n) => n.offsetParent !== null,
      );
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open]);

  if (!mounted) return null;

  const drawer = variant === 'drawer';
  const panelMotion = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : drawer
      ? { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' } }
      : { initial: { opacity: 0, scale: 0.96, y: 12 }, animate: { opacity: 1, scale: 1, y: 0 }, exit: { opacity: 0, scale: 0.97, y: 8 } };

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className={cn('fixed inset-0 z-50 flex', drawer ? 'justify-end' : size === 'full' ? 'items-stretch justify-center' : 'items-end justify-center sm:items-center sm:p-6')}>
          <motion.div
            className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            aria-hidden
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descId : undefined}
            tabIndex={-1}
            {...panelMotion}
            transition={{ type: 'tween', ease: [0.22, 1, 0.36, 1], duration: 0.26 }}
            className={cn(
              'relative flex max-h-[92dvh] w-full flex-col bg-card shadow-pop outline-none',
              drawer
                ? cn('h-dvh max-h-dvh', drawerWidths[size])
                : size === 'full'
                  ? 'h-dvh max-h-dvh'
                  : cn('rounded-t-[20px] sm:rounded-card', widths[size]),
            )}
          >
            <header className="flex items-start gap-3 border-b border-line px-5 pb-4 pt-5 sm:px-6">
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="font-serif text-xl font-semibold leading-tight text-ink">
                  {title}
                </h2>
                {description ? (
                  <p id={descId} className="mt-1 text-sm text-muted">
                    {description}
                  </p>
                ) : null}
              </div>
              {headerExtra}
              <button
                type="button"
                onClick={onClose}
                className="-mr-2 -mt-1 inline-flex h-10 w-10 items-center justify-center rounded-full text-muted transition hover:bg-soft hover:text-ink"
                aria-label="Close"
              >
                <Icon name="x" size={20} />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
            {footer ? (
              <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
                {footer}
              </footer>
            ) : null}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
