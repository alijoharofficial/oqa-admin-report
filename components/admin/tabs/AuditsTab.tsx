'use client';

import { Chip } from '@/components/ui/Chip';
import { auditReasonLabels } from '@/lib/admin/audit';
import { useAdmin } from '../AdminContext';
import { AdminInfoTip, DataTable, EmptyState, FilterPills, Row, SectionTitle, Td, when } from '../parts';

export function AuditsTab() {
  const { view, filters, setFilters, openPanel } = useAdmin();
  const pending = view.audits.filter((a) => a.status === 'pending');
  const rows = filters.audits === 'pending' ? pending : view.audits;
  const rates = view.config.config.monitor.audit;
  return (
    <section aria-labelledby="au-title">
      <SectionTitle
        title={<span id="au-title">Audits</span>}
        info={<AdminInfoTip id="audits" label="Audits" />}
        meta={
          <FilterPills
            label="Show"
            value={filters.audits}
            onChange={(v) => setFilters({ audits: v })}
            options={[
              { value: 'pending', label: 'Pending', count: pending.length },
              { value: 'all', label: 'All', count: view.audits.length },
            ]}
          />
        }
      />
      <p className="-mt-1 mb-3 text-sm text-muted">
        Sampled: about {Math.round(rates.randomRate * 100)}% of reviews at random, {Math.round(rates.overturnedBeforeRate * 100)}% for monitors overturned before
        {rates.allConfirmedRedFlags ? ', and every confirmed red flag' : ''}.
      </p>
      {rows.length ? (
        <DataTable label="Audit queue" head={['Class', 'Teacher → student', 'Monitor', 'Why sampled', 'Decisions', 'Status']}>
          {rows.map((a) => (
            <Row key={a.id} id={a.id} label={`Audit ${a.monitor}'s review of ${a.teacher} to ${a.student}. Open`} onOpen={() => openPanel({ type: 'audit', id: a.id })} muted={a.status === 'done'}>
              <Td className="whitespace-nowrap tabular-nums">{when(a.classDate)}</Td>
              <Td>
                <span className="font-medium text-ink">{a.teacher}</span> <span className="text-muted">→</span> {a.student}
              </Td>
              <Td>{a.monitor}</Td>
              <Td>
                <span className="flex flex-wrap gap-1">
                  {a.reasons.map((r) => (
                    <Chip key={r} tone={r === 'red_flag' ? 'danger' : r === 'overturned_before' ? 'warning' : 'neutral'} size="sm">
                      {auditReasonLabels[r]}
                    </Chip>
                  ))}
                </span>
              </Td>
              <Td className="tabular-nums">{a.decisions} + ratings</Td>
              <Td>
                <Chip tone={a.status === 'pending' ? 'auto' : 'success'} size="sm">
                  {a.status === 'pending' ? 'Pending' : 'Done'}
                </Chip>
              </Td>
            </Row>
          ))}
        </DataTable>
      ) : (
        <EmptyState title="No audits waiting" text="Sampled reviews appear here for you to agree or overturn." />
      )}
    </section>
  );
}
