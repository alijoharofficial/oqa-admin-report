'use client';

import { useEffect, useState } from 'react';
import { EvidenceTabs } from '@/components/monitor/EvidenceTabs';
import { ClassReceiptModal, SubmitReviewModal } from '@/components/monitor/Modals';
import { PlayerCard } from '@/components/monitor/PlayerCard';
import { ReviewForm } from '@/components/monitor/ReviewForm';
import { ReviewProvider, useReview } from '@/components/monitor/ReviewContext';
import { SubmitReviewButton } from '@/components/monitor/ReviewHeader';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { clearDraft } from '@/lib/monitor';
import { cn } from '@/lib/cn';
import type { ComponentId } from '@/lib/report/types';
import type { ClassDetail } from '@/lib/data/adminApi';
import { useAdmin } from '../AdminContext';
import { BeforeAfter, hoursText } from '../parts';
import { bucketChip } from '../tabs/ReviewsTab';
import { useDetail } from '../useDetail';

/** Reassign a late review to another monitor. */
export function ReassignDialog({ classId, onClose }: { classId: string | null; onClose: () => void }) {
  const { api, view, run, flash } = useAdmin();
  const row = view.reviews.find((r) => r.classId === classId);
  const [to, setTo] = useState('');
  useEffect(() => setTo(''), [classId]);
  // Lightest workload first.
  const load = (id: string) => view.reviews.filter((r) => r.monitorId === id).length;
  const options = view.monitorList.filter((m) => m.id !== row?.monitorId).sort((a, b) => load(a.id) - load(b.id));
  const m = view.config.config.monitor;
  const missed = row && row.hoursOpen > m.missedReviewHours;
  return (
    <Modal
      open={!!classId}
      onClose={onClose}
      size="sm"
      title="Reassign review"
      description={row ? `${row.teacher} → ${row.student} · with ${row.monitor} for ${hoursText(row.hoursOpen)}` : undefined}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!to}
            onClick={async () => {
              if (!row) return;
              const name = view.monitorList.find((x) => x.id === to)?.name ?? '';
              const r = await run(() => api.reassignReview(row.classId, to), `Review reassigned to ${name}`);
              if (r) {
                flash(row.classId);
                onClose();
              }
            }}
          >
            <Icon name="swap" size={16} /> Reassign
          </Button>
        </>
      }
    >
      {row ? (
        <div className="grid gap-3">
          <Chip tone={bucketChip[row.bucket].tone}>{bucketChip[row.bucket].label}</Chip>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-sm font-medium">Pick a monitor</legend>
            {options.map((o) => (
              <label key={o.id} className={cn('flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition', to === o.id ? 'border-accent bg-accent-soft/50' : 'border-line hover:bg-soft')}>
                <input type="radio" name="reassign-to" value={o.id} checked={to === o.id} onChange={() => setTo(o.id)} className="accent-[var(--accent)]" />
                <span className="flex-1 font-medium">{o.name}</span>
                <span className="text-xs text-muted">{load(o.id)} open</span>
              </label>
            ))}
          </fieldset>
          <p className="text-xs text-muted">
            {missed
              ? `This review is past ${m.missedReviewHours} hrs, so it counts as ${m.missedReviewScore} for ${row.monitor}.`
              : `${row.monitor}'s review counts as missed (${m.missedReviewScore}) once ${m.missedReviewHours} hrs have passed since class end. The new monitor gets a fresh ${m.timeliness.reviewWithinHours}-hr window.`}
          </p>
        </div>
      ) : null}
    </Modal>
  );
}

function ReviewMyselfBody({ detail, onDone }: { detail: ClassDetail; onDone: () => void }) {
  const { api, run, flash } = useAdmin();
  const { state, req, readOnly, now, teacherScore, reviewedScore } = useReview();
  const toast = useToast();
  const [modal, setModal] = useState<null | 'submit' | { receipt: ComponentId | undefined }>(null);

  const trySubmit = () => {
    const missing = req.checklist.find((c) => !c.met);
    if (missing) {
      toast(missing.label, 'warning');
      return;
    }
    setModal('submit');
  };
  const confirm = async () => {
    setModal(null);
    const submitted = { draft: state.draft, observation: state.obs, submittedAt: now };
    const r = await run(() => api.submitAdminReview(detail.cls.id, submitted), 'Review submitted — class score is final');
    if (r) {
      clearDraft(window.localStorage, detail.cls.id);
      flash(detail.cls.id);
      onDone();
    }
  };

  return (
    <>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid min-w-0 gap-5">
          <div id="admin-player">
            <PlayerCard devSpeeds={false} />
          </div>
          <EvidenceTabs onComponent={(focus) => setModal({ receipt: focus })} />
        </div>
        <aside aria-label="Review form" className="grid gap-4 lg:sticky lg:top-0">
          <div className="rounded-card border border-line bg-card p-4 shadow-card">
            <p className="text-xs text-muted">Teacher&apos;s class score</p>
            <p className="mt-1 font-serif text-2xl font-semibold">
              <BeforeAfter before={teacherScore.total} after={reviewedScore.total} label="Teacher's class score" />
            </p>
            <p className="text-xs text-muted">Updates as you decide. Reviewed by admin — not counted in any monitor&apos;s quality.</p>
          </div>
          <ReviewForm />
          {!readOnly ? (
            <SubmitReviewButton onSubmit={trySubmit} full />
          ) : null}
        </aside>
      </div>
      <SubmitReviewModal open={modal === 'submit'} onClose={() => setModal(null)} onConfirm={confirm} />
      <ClassReceiptModal open={!!modal && typeof modal === 'object'} onClose={() => setModal(null)} focus={modal && typeof modal === 'object' ? modal.receipt : undefined} />
    </>
  );
}

/** "Review myself": the monitor's review form, full screen. */
export function ReviewMyselfModal({ classId, onClose }: { classId: string | null; onClose: () => void }) {
  const { api, view } = useAdmin();
  const { data: detail } = useDetail(classId ? () => api.getClass(classId) : null, [classId]);
  const ready = detail && detail.cls.id === classId;
  return (
    <Modal
      open={!!classId}
      onClose={onClose}
      size="full"
      title={ready ? `Review: ${detail.teacher.name} → ${detail.student.name}` : 'Review'}
      description={ready ? `Class ${detail.cls.id} · assigned to ${detail.monitor.name} · same form the monitors use` : undefined}
    >
      {ready ? (
        detail.cls.review.submitted ? (
          <p className="text-sm text-muted">This class is already reviewed.</p>
        ) : (
          <ReviewProvider
            key={detail.cls.id}
            ms={{ ...detail.cls.ms, submitted: null, audit: null }}
            now={view.now}
            profile={detail.adminProfile}
            classConfig={detail.version.config.scoring}
            playbackRate={1}
          >
            <ReviewMyselfBody detail={detail} onDone={onClose} />
          </ReviewProvider>
        )
      ) : (
        <p className="text-sm text-muted">Loading…</p>
      )}
    </Modal>
  );
}
