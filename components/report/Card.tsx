import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function Card({
  title,
  subtitle,
  action,
  children,
  className,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('rounded-card border border-line bg-card p-4 shadow-card sm:p-5', className)}>
      {title ? (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="font-serif text-lg font-semibold leading-tight text-ink">{title}</h3>
            {subtitle ? <p className="mt-0.5 text-sm text-muted">{subtitle}</p> : null}
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** Heading above a main-column section. */
export function SectionHeading({
  id,
  title,
  subtitle,
  meta,
}: {
  id: string;
  title: ReactNode;
  subtitle?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
      <div>
        <h2 id={id} className="font-serif text-xl font-semibold leading-tight text-ink">
          {title}
        </h2>
        {subtitle ? <p className="mt-0.5 text-sm text-muted">{subtitle}</p> : null}
      </div>
      {meta ? <div className="text-sm">{meta}</div> : null}
    </div>
  );
}
