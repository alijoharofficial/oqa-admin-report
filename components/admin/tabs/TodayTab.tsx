'use client';

import { motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon, type IconName } from '@/components/ui/Icon';
import { cn } from '@/lib/cn';
import type { ActionItem, ActionKind } from '@/lib/admin/stats';
import { useAdmin } from '../AdminContext';
import { AdminInfoTip, CountUp, EmptyState, ScoreBadge, SectionTitle, when } from '../parts';
import type { AdminHelpId } from '@/lib/admin/helpTexts';

const stagger = { show: { transition: { staggerChildren: 0.05 } } };
const rise = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] as const } } };

const kindStyle: Record<ActionKind, { icon: IconName; tone: string; label: string }> = {
  red_flag: { icon: 'flag', tone: 'bg-danger-soft text-danger', label: 'Red flag' },
  review: { icon: 'clock', tone: 'bg-warn-bg text-warn-ink', label: 'Review' },
  urgent_concern: { icon: 'alert', tone: 'bg-danger-soft text-danger', label: 'Urgent concern' },
  complaint: { icon: 'chat', tone: 'bg-accent-soft text-accent', label: 'Parent complaint' },
  audit: { icon: 'search', tone: 'bg-soft text-ink', label: 'Audit' },
};

function ActionCard({ item }: { item: ActionItem }) {
  const { openPanel, openReassign, openReviewMyself, openClass, highlight, view } = useAdmin();
  const s = kindStyle[item.kind];
  const m = view.config.config.monitor;
  const primary =
    item.kind === 'red_flag'
      ? { label: 'Take action', onClick: () => openPanel({ type: 'redFlag', id: item.refId }), variant: 'danger' as const }
      : item.kind === 'review'
        ? { label: 'Reassign', onClick: () => openReassign(item.classId), variant: 'primary' as const }
        : item.kind === 'audit'
          ? { label: 'Start audit', onClick: () => openPanel({ type: 'audit', id: item.refId }), variant: 'primary' as const }
          : { label: item.kind === 'complaint' ? 'Respond' : 'Open', onClick: () => openPanel({ type: 'issue', id: item.refId }), variant: 'primary' as const };
  return (
    <motion.li variants={rise} layout className={cn('rounded-card border border-line bg-card p-3.5 shadow-card sm:p-4', highlight.has(item.refId) && 'row-pulse')}>
      <div className="flex flex-wrap items-center gap-3">
        <span className={cn('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full', s.tone)} aria-hidden>
          <Icon name={s.icon} size={17} />
        </span>
        <div className="min-w-[14rem] flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold text-ink">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted">{s.label}</span>
            {item.bucket ? (
              <Chip tone={item.bucket === 'overdue' ? 'warning' : 'danger'} size="sm">
                {item.bucket === 'missed' ? `Missed ${m.missedReviewHours}+ hrs` : item.bucket === 'escalated' ? `Escalated ${m.escalateAfterHours}+ hrs` : `Overdue ${m.timeliness.reviewWithinHours}+ hrs`}
              </Chip>
            ) : null}
          </p>
          <p className="truncate text-sm text-ink">{item.title}</p>
          {item.detail ? <p className="line-clamp-1 text-xs text-muted">{item.detail}</p> : null}
        </div>
        <span className="hidden text-xs text-muted xl:inline">{when(new Date(item.at).toISOString())}</span>
        <div className="ml-auto flex items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => openClass(item.classId)} aria-label={`Open class report ${item.classId}`}>
            Class
          </Button>
          {item.kind === 'review' ? (
            <Button size="sm" variant="secondary" onClick={() => openReviewMyself(item.classId)}>
              Review myself
            </Button>
          ) : null}
          <Button size="sm" variant={primary.variant} onClick={primary.onClick}>
            {primary.label}
          </Button>
        </div>
      </div>
    </motion.li>
  );
}

function Kpi({ label, value, digits = 2, suffix, help, tone, onClick }: { label: string; value: number | null; digits?: number; suffix?: string; help: AdminHelpId; tone?: 'danger'; onClick?: () => void }) {
  const body = (
    <>
      <span className="flex items-center gap-1 text-xs text-muted">
        {label}
        <AdminInfoTip id={help} label={label} />
      </span>
      <span className={cn('mt-1 block font-serif text-3xl font-semibold leading-none', tone === 'danger' && value ? 'text-danger' : 'text-ink')}>
        <CountUp value={value} digits={digits} suffix={suffix} />
      </span>
      {value === null ? <span className="mt-1 block text-xs text-muted">No classes in this period yet</span> : null}
    </>
  );
  return (
    <motion.div variants={rise} className="rounded-card border border-line bg-card p-4 shadow-card">
      {onClick ? (
        <div className="flex items-end justify-between gap-2">
          <div>{body}</div>
          <Button size="sm" variant="ghost" onClick={onClick} aria-label={`Open ${label}`}>
            <Icon name="chevronRight" size={16} />
          </Button>
        </div>
      ) : (
        body
      )}
    </motion.div>
  );
}

export function TodayTab() {
  const { view, openClass, setTab, setFilters } = useAdmin();
  const d = view.digest;
  const k = view.kpis;
  return (
    <motion.div className="grid gap-6" variants={stagger} initial="hidden" animate="show">
      <motion.div variants={rise} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Average class score" value={k.avgClassScore} help="avgClassScore" />
        <Kpi label="Average review quality" value={k.avgReviewQuality} help="avgReviewQuality" />
        <Kpi label="Reviews on time" value={k.onTimePct} digits={0} suffix="%" help="onTime" />
        <Kpi
          label="Open red flags"
          value={k.openRedFlags}
          digits={0}
          help="openFlags"
          tone="danger"
          onClick={() => {
            setFilters({ redFlags: 'open' });
            setTab('red-flags');
          }}
        />
      </motion.div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="needs-action">
          <SectionTitle
            title={<span id="needs-action">Needs your action</span>}
            meta={<span className="text-muted">{view.actions.length ? `${view.actions.length} item${view.actions.length === 1 ? '' : 's'}, most urgent first` : ''}</span>}
          />
          {view.actions.length ? (
            <motion.ol className="grid gap-2.5" variants={stagger} initial="hidden" animate="show" aria-label="Action items, most urgent first">
              {view.actions.map((a) => (
                <ActionCard key={a.key} item={a} />
              ))}
            </motion.ol>
          ) : (
            <EmptyState title="All clear" text="No red flags, late reviews, concerns or audits need you right now." />
          )}
        </section>

        <motion.section variants={rise} aria-labelledby="digest" className="self-start rounded-card border border-line bg-card p-4 shadow-card sm:p-5">
          <h2 id="digest" className="font-serif text-lg font-semibold">
            Daily digest
          </h2>
          <p className="text-sm text-muted">Yesterday · {when(`${d.day}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'short' })}</p>
          <dl className="mt-4 grid grid-cols-2 gap-2.5">
            {[
              ['Classes', d.total],
              ['Held', d.held],
              ['No-shows', d.noShows],
              ['Teacher absences', d.teacherAbsences],
              ['Disputes rejected', d.rejectedDisputes],
              ['Red flags confirmed / rejected', `${d.redFlagsConfirmed} / ${d.redFlagsRejected}`],
            ].map(([label, v]) => (
              <div key={String(label)} className="rounded-xl bg-soft/60 px-3 py-2.5">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-5 text-sm font-semibold">Class score under 3</h3>
          {d.lowScores.length ? (
            <ul className="mt-2 grid gap-1.5">
              {d.lowScores.map((x) => (
                <li key={x.classId}>
                  <button
                    type="button"
                    onClick={() => openClass(x.classId)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition hover:bg-soft"
                  >
                    <span className="min-w-0 truncate">
                      {x.teacher} → {x.student}
                    </span>
                    <ScoreBadge value={x.score} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-muted">None — every class scored 3 or more.</p>
          )}
        </motion.section>
      </div>
    </motion.div>
  );
}
