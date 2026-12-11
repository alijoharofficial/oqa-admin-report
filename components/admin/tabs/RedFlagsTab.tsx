'use client';

import { Chip, type ChipTone } from '@/components/ui/Chip';
import { redFlagKindLabels, redFlagSourceLabels, severityLabels } from '@/lib/monitor/labels';
import type { MonitorFlagDecision, AdminFlagStatus } from '@/lib/admin/types';
import type { RedFlagSource } from '@/lib/monitor/types';
import { useAdmin } from '../AdminContext';
import { AdminInfoTip, DataTable, EmptyState, FilterPills, Row, SectionTitle, Td, when } from '../parts';

export const decisionChip: Record<MonitorFlagDecision, { tone: ChipTone; label: string }> = {
  pending: { tone: 'warning', label: 'Pending' },
  confirmed: { tone: 'danger', label: 'Confirmed' },
  rejected: { tone: 'neutral', label: 'Rejected' },
};

export const flagStatusChip: Record<AdminFlagStatus, { tone: ChipTone; label: string }> = {
  open: { tone: 'danger', label: 'Open' },
  action_taken: { tone: 'warning', label: 'Action taken' },
  closed: { tone: 'success', label: 'Closed' },
};

const severityTone = { low: 'neutral', medium: 'warning', high: 'danger' } as const;

export function RedFlagsTab() {
  const { view, filters, setFilters, openPanel } = useAdmin();
  const open = view.redFlags.filter((r) => r.status !== 'closed');
  const rows = filters.redFlags === 'open' ? open : view.redFlags;
  return (
    <section aria-labelledby="rf-title">
      <SectionTitle
        title={<span id="rf-title">Red flags</span>}
        info={<AdminInfoTip id="redFlags" label="Red flags" />}
        meta={
          <FilterPills
            label="Show"
            value={filters.redFlags}
            onChange={(v) => setFilters({ redFlags: v })}
            options={[
              { value: 'open', label: 'Needs action', count: open.length },
              { value: 'all', label: 'All', count: view.redFlags.length },
            ]}
          />
        }
      />
      {rows.length ? (
        <DataTable label="Red flags" head={['Detected', 'Teacher → student', 'Type', 'Source', 'Monitor decision', 'Severity', 'Admin status']}>
          {rows.map((r) => (
            <Row key={r.id} id={r.id} label={`${redFlagKindLabels[r.kind]}, ${r.teacher} to ${r.student}. Open`} onOpen={() => openPanel({ type: 'redFlag', id: r.id })} muted={r.status === 'closed'}>
              <Td className="whitespace-nowrap tabular-nums">{when(r.detectedAt)}</Td>
              <Td>
                <span className="font-medium text-ink">{r.teacher}</span> <span className="text-muted">→</span> {r.student}
              </Td>
              <Td className="whitespace-nowrap">{redFlagKindLabels[r.kind]}</Td>
              <Td className="whitespace-nowrap text-muted">{r.sources.map((s) => redFlagSourceLabels[s as RedFlagSource]).join(', ')}</Td>
              <Td>
                <span className="inline-flex flex-wrap items-center gap-1">
                  <Chip tone={decisionChip[r.monitorDecision].tone} size="sm">
                    {decisionChip[r.monitorDecision].label}
                  </Chip>
                  {r.decision !== r.monitorDecision ? (
                    <Chip tone="accent" size="sm">
                      Admin: {decisionChip[r.decision].label}
                    </Chip>
                  ) : null}
                </span>
              </Td>
              <Td>
                <Chip tone={severityTone[r.severity]} size="sm">
                  {severityLabels[r.severity]}
                </Chip>
              </Td>
              <Td>
                <Chip tone={flagStatusChip[r.status].tone} size="sm">
                  {flagStatusChip[r.status].label}
                </Chip>
              </Td>
            </Row>
          ))}
        </DataTable>
      ) : (
        <EmptyState title="No red flags need action" text="New red flags appear here as soon as they are detected." />
      )}
    </section>
  );
}
