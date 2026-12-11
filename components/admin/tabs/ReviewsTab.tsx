'use client';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import type { ReviewBucket } from '@/lib/admin/scores';
import type { ReviewRow } from '@/lib/data/adminApi';
import { useAdmin } from '../AdminContext';
import { AdminInfoTip, DataTable, EmptyState, FilterPills, Row, SectionTitle, Td, hoursText, when } from '../parts';

export const bucketChip: Record<ReviewBucket, { tone: 'warning' | 'danger' | 'neutral' | 'success'; label: string }> = {
  overdue: { tone: 'warning', label: 'Overdue' },
  escalated: { tone: 'danger', label: 'Escalated' },
  missed: { tone: 'danger', label: 'Missed' },
  on_time: { tone: 'neutral', label: 'On time' },
  done: { tone: 'success', label: 'Reviewed' },
};

function ReviewTable({ rows, title, hint }: { rows: ReviewRow[]; title: string; hint: string }) {
  const { openReassign, openReviewMyself, openClass } = useAdmin();
  if (!rows.length) return null;
  return (
    <section className="grid gap-2" aria-label={title}>
      <h3 className="flex items-baseline gap-2 text-sm font-semibold">
        {title} <span className="font-normal text-muted">· {hint}</span>
      </h3>
      <DataTable label={title} head={['Class ended', 'Teacher → student', 'Monitor', 'Open for', 'Status', '']}>
        {rows.map((r) => (
          <Row key={r.classId} id={r.classId} label={`${r.teacher} to ${r.student}, ${bucketChip[r.bucket].label}. Open class report`} onOpen={() => openClass(r.classId)}>
            <Td className="whitespace-nowrap tabular-nums">{when(r.classEnd)}</Td>
            <Td>
              <span className="font-medium text-ink">{r.teacher}</span> <span className="text-muted">→</span> {r.student}
            </Td>
            <Td>
              {r.monitor}
              {r.reassigned ? (
                <Chip tone="neutral" size="sm" className="ml-1.5">
                  Reassigned
                </Chip>
              ) : null}
            </Td>
            <Td className="whitespace-nowrap tabular-nums">{hoursText(r.hoursOpen)}</Td>
            <Td>
              <Chip tone={bucketChip[r.bucket].tone} size="sm">
                {bucketChip[r.bucket].label}
              </Chip>
            </Td>
            <Td className="whitespace-nowrap text-right">
              <span className="inline-flex gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => openReviewMyself(r.classId)}>
                  Review myself
                </Button>
                <Button size="sm" variant="primary" onClick={() => openReassign(r.classId)}>
                  Reassign
                </Button>
              </span>
            </Td>
          </Row>
        ))}
      </DataTable>
    </section>
  );
}

export function ReviewsTab() {
  const { view, filters, setFilters } = useAdmin();
  const m = view.config.config.monitor;
  const by = (b: ReviewBucket) => view.reviews.filter((r) => r.bucket === b);
  const late = view.reviews.filter((r) => r.bucket !== 'on_time');
  const show = (b: ReviewBucket) => filters.reviews === 'all' || filters.reviews === b;
  return (
    <section aria-labelledby="rv-title" className="grid gap-5">
      <SectionTitle
        title={<span id="rv-title">Reviews</span>}
        info={<AdminInfoTip id="overdue" label="Overdue reviews" />}
        meta={
          <FilterPills
            label="Show"
            value={filters.reviews}
            onChange={(v) => setFilters({ reviews: v })}
            options={[
              { value: 'all', label: 'All late', count: late.length },
              { value: 'overdue', label: 'Overdue', count: by('overdue').length },
              { value: 'escalated', label: 'Escalated', count: by('escalated').length },
              { value: 'missed', label: 'Missed', count: by('missed').length },
            ]}
          />
        }
      />
      <div className="-mt-3 flex flex-wrap items-center gap-2 text-sm">
        <Chip tone={view.provisionalCount ? 'warning' : 'success'} icon="hourglass">
          {view.provisionalCount} class score{view.provisionalCount === 1 ? ' is' : 's are'} still provisional
        </Chip>
        <AdminInfoTip id="provisional" label="provisional class scores" />
        <span className="text-muted">because their monitor review isn&apos;t done yet.</span>
      </div>
      {late.length === 0 ? <EmptyState title="Every review is on time" text={`Reviews show here after ${m.timeliness.reviewWithinHours} hours without a review.`} /> : null}
      {show('missed') ? <ReviewTable rows={by('missed')} title="Missed" hint={`${m.missedReviewHours}+ hrs — scored ${m.missedReviewScore} for the original monitor`} /> : null}
      {show('escalated') ? <ReviewTable rows={by('escalated')} title="Escalated" hint={`${m.escalateAfterHours}+ hrs`} /> : null}
      {show('overdue') ? <ReviewTable rows={by('overdue')} title="Overdue" hint={`past ${m.timeliness.reviewWithinHours} hrs`} /> : null}
    </section>
  );
}
