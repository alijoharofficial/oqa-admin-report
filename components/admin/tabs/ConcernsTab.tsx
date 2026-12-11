'use client';

import { Chip } from '@/components/ui/Chip';
import { concernLabels } from '@/lib/report/labels';
import type { IssueStatus } from '@/lib/admin/types';
import type { IssueRow } from '@/lib/data/adminApi';
import { useAdmin } from '../AdminContext';
import { AdminInfoTip, DataTable, EmptyState, FilterPills, Row, SectionTitle, Td, when } from '../parts';

export const issueStatusChip: Record<IssueStatus, { tone: 'danger' | 'warning' | 'success'; label: string }> = {
  open: { tone: 'danger', label: 'Open' },
  in_progress: { tone: 'warning', label: 'In progress' },
  resolved: { tone: 'success', label: 'Resolved' },
};

export const issueCategoryLabel = (c: IssueRow['category']) =>
  c in concernLabels ? concernLabels[c as keyof typeof concernLabels] : c === 'teaching_quality' ? 'Teaching quality' : c === 'billing' ? 'Billing' : 'Schedule';

function IssueTable({ rows, title }: { rows: IssueRow[]; title: string }) {
  const { openPanel } = useAdmin();
  return (
    <section className="grid gap-2" aria-label={title}>
      <h3 className="text-sm font-semibold">{title}</h3>
      {rows.length ? (
        <DataTable label={title} head={['Raised', 'From', 'Class', 'About', 'Status']}>
          {rows.map((i) => (
            <Row key={i.id} id={i.id} label={`${i.urgent ? 'Urgent: ' : ''}${issueCategoryLabel(i.category)} from ${i.from}. Open`} onOpen={() => openPanel({ type: 'issue', id: i.id })} muted={i.status === 'resolved'}>
              <Td className="whitespace-nowrap tabular-nums">{when(i.createdAt)}</Td>
              <Td className="whitespace-nowrap">
                {i.urgent ? (
                  <Chip tone="danger" size="sm" icon="alert" className="mr-1.5">
                    Urgent
                  </Chip>
                ) : null}
                {i.from}
              </Td>
              <Td className="whitespace-nowrap">
                {i.teacher} <span className="text-muted">→</span> {i.student}
              </Td>
              <Td>
                <span className="block font-medium text-ink">{issueCategoryLabel(i.category)}</span>
                <span className="line-clamp-1 text-xs text-muted">{i.text}</span>
              </Td>
              <Td>
                <Chip tone={issueStatusChip[i.status].tone} size="sm">
                  {issueStatusChip[i.status].label}
                </Chip>
              </Td>
            </Row>
          ))}
        </DataTable>
      ) : (
        <p className="rounded-card border border-dashed border-line-strong px-4 py-5 text-center text-sm text-muted">Nothing here.</p>
      )}
    </section>
  );
}

export function ConcernsTab() {
  const { view, filters, setFilters } = useAdmin();
  const open = view.issues.filter((i) => i.status !== 'resolved');
  const rows = filters.concerns === 'open' ? open : view.issues;
  return (
    <section aria-labelledby="cc-title" className="grid gap-5">
      <SectionTitle
        title={<span id="cc-title">Concerns &amp; complaints</span>}
        info={<AdminInfoTip id="concerns" label="Concerns and complaints" />}
        meta={
          <FilterPills
            label="Show"
            value={filters.concerns}
            onChange={(v) => setFilters({ concerns: v })}
            options={[
              { value: 'open', label: 'Open', count: open.length },
              { value: 'all', label: 'All', count: view.issues.length },
            ]}
          />
        }
      />
      {rows.length ? (
        <>
          <IssueTable title="Teacher concerns" rows={rows.filter((i) => i.kind === 'teacher_concern')} />
          <IssueTable title="Parent complaints" rows={rows.filter((i) => i.kind === 'parent_complaint')} />
        </>
      ) : (
        <EmptyState title="No open concerns or complaints" />
      )}
    </section>
  );
}
