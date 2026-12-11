'use client';

import { Chip } from '@/components/ui/Chip';
import { qualityWarningLabels } from '@/lib/monitor';
import { useAdmin } from '../AdminContext';
import { DataTable, Row, ScoreBadge, SectionTitle, Sparkline, Td } from '../parts';

export function TeachersTab() {
  const { view, openPanel } = useAdmin();
  return (
    <section aria-labelledby="tt-title">
      <SectionTitle title={<span id="tt-title">Teachers</span>} meta={<span className="text-muted">Lowest average first · {view.range.from === view.range.to ? view.range.from : `${view.range.from} to ${view.range.to}`}</span>} />
      <DataTable
        label="Teachers"
        head={['Teacher', 'Classes', 'Avg class score', 'Trend', 'Late joins', 'No-show waits', 'Edits', 'Disputes ✓ / ✗', 'Red flags', 'Leave days']}
      >
        {view.teachers.map((t) => (
          <Row key={t.id} id={t.id} label={`${t.name}, average ${t.average ?? 'none'}. Open`} onOpen={() => openPanel({ type: 'teacher', id: t.id })}>
            <Td>
              <span className="font-medium text-ink">{t.name}</span>
              <span className="ml-1.5 inline-flex gap-1">
                {t.probation ? (
                  <Chip tone="warning" size="sm">
                    Probation
                  </Chip>
                ) : null}
                {t.coaching ? (
                  <Chip tone="auto" size="sm">
                    Coaching
                  </Chip>
                ) : null}
              </span>
            </Td>
            <Td className="tabular-nums">{t.classes}</Td>
            <Td>
              <ScoreBadge value={t.average} />
            </Td>
            <Td>
              <Sparkline values={t.trend} label={`${t.name} score trend`} />
            </Td>
            <Td className="tabular-nums">{t.lateJoins}</Td>
            <Td className="tabular-nums">{t.noShowWaits}</Td>
            <Td className="tabular-nums">{Math.round(t.editsRate * 100)}%</Td>
            <Td className="tabular-nums">
              <span className="text-success">{t.disputesAccepted}</span> / <span className="text-danger">{t.disputesRejected}</span>
            </Td>
            <Td className="tabular-nums">{t.redFlags ? <span className="font-semibold text-danger">{t.redFlags}</span> : 0}</Td>
            <Td className="tabular-nums">{t.leaveDays}</Td>
          </Row>
        ))}
      </DataTable>
    </section>
  );
}

export function MonitorsTab() {
  const { view, openPanel } = useAdmin();
  const ring = view.config.config.monitor.ring;
  const part = (v: number | null) => <ScoreBadge value={v} bands={ring} />;
  return (
    <section aria-labelledby="mt-title">
      <SectionTitle title={<span id="mt-title">Monitors</span>} meta={<span className="text-muted">Lowest review quality first</span>} />
      <DataTable label="Monitors" head={['Monitor', 'Reviews', 'Avg review quality', 'Timeliness', 'Accuracy', 'Live response', 'Overdue / missed', 'Warnings']}>
        {view.monitors.map((m) => (
          <Row key={m.id} id={m.id} label={`${m.name}, review quality ${m.average ?? 'none'}. Open`} onOpen={() => openPanel({ type: 'monitor', id: m.id })}>
            <Td className="font-medium text-ink">{m.name}</Td>
            <Td className="tabular-nums">{m.reviewsDone}</Td>
            <Td>{part(m.average)}</Td>
            <Td>{part(m.parts.timeliness)}</Td>
            <Td>{part(m.parts.accuracy)}</Td>
            <Td>{part(m.parts.live)}</Td>
            <Td className="tabular-nums">
              <span className={m.overdue ? 'text-warn-ink' : ''}>{m.overdue}</span> / <span className={m.missed ? 'font-semibold text-danger' : ''}>{m.missed}</span>
            </Td>
            <Td>
              <span className="flex flex-wrap gap-1">
                {m.warnings.length ? (
                  m.warnings.map((w) => (
                    <Chip key={w} tone="warning" size="sm" icon="alert">
                      {w === 'very_quick' ? `Too fast ×${m.tooFast}` : qualityWarningLabels[w]}
                    </Chip>
                  ))
                ) : (
                  <span className="text-muted">—</span>
                )}
              </span>
            </Td>
          </Row>
        ))}
      </DataTable>
    </section>
  );
}
