'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { Segmented } from '@/components/ui/Segmented';
import { TextArea } from '@/components/ui/Field';
import { negativeSignLabels, ratingIds, ratingLabels } from '@/lib/monitor/labels';
import type { NegativeSign } from '@/lib/monitor/types';
import type { IssueStatus } from '@/lib/admin/types';
import { useAdmin } from '../AdminContext';
import { Field, ScoreBadge, inputClass, when } from '../parts';
import { issueCategoryLabel, issueStatusChip } from '../tabs/ConcernsTab';
import { useDetail } from '../useDetail';

export function IssueDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { api, view, run, openClass, flash } = useAdmin();
  const issue = view.issues.find((i) => i.id === id);
  const { data: detail } = useDetail(issue ? () => api.getClass(issue.classId) : null, [issue?.classId]);
  const [status, setStatus] = useState<IssueStatus>('open');
  const [response, setResponse] = useState('');
  const [contactAt, setContactAt] = useState('');
  useEffect(() => {
    if (!issue) return;
    setStatus(issue.status);
    setResponse(issue.response);
    setContactAt('');
  }, [issue?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const sub = detail?.cls.review.submitted;
  const ratings = sub ? ratingIds.filter((r) => typeof sub.draft.ratings[r] === 'number') : [];
  const negs = sub ? (Object.keys(sub.draft.negativeSigns) as NegativeSign[]) : [];
  const save = async () => {
    if (!issue) return;
    const r = await run(
      () => api.updateIssue(issue.id, { status, response }),
      status === 'resolved' ? `${issue.kind === 'parent_complaint' ? 'Complaint' : 'Concern'} resolved` : 'Saved',
    );
    if (r) {
      flash(issue.id);
      if (status === 'resolved') onClose();
    }
  };
  const logContact = async () => {
    if (!issue) return;
    const at = contactAt ? new Date(new Date(`${contactAt}:00Z`).getTime() - 5 * 3_600_000).toISOString() : new Date(view.now).toISOString();
    if (await run(() => api.updateIssue(issue.id, { contactParentAt: at }), 'Parent contact logged')) setContactAt('');
  };

  return (
    <Modal
      open={!!id}
      onClose={onClose}
      variant="drawer"
      size="lg"
      title={issue ? `${issue.kind === 'parent_complaint' ? 'Parent complaint' : 'Teacher concern'}: ${issueCategoryLabel(issue.category)}` : 'Concern'}
      description={issue ? `From ${issue.from} · ${when(issue.createdAt)}` : undefined}
      footer={
        issue ? (
          <>
            <Button onClick={onClose}>Close</Button>
            <Button variant="primary" onClick={save} disabled={status === 'resolved' && !response.trim()}>
              <Icon name="check" size={16} /> {status === 'resolved' ? 'Resolve' : 'Save'}
            </Button>
          </>
        ) : undefined
      }
    >
      {issue ? (
        <div className="grid gap-5">
          <div className="flex flex-wrap items-center gap-2">
            {issue.urgent ? (
              <Chip tone="danger" icon="alert">
                Urgent
              </Chip>
            ) : null}
            <Chip tone={issueStatusChip[issue.status].tone}>{issueStatusChip[issue.status].label}</Chip>
          </div>
          <blockquote className="rounded-xl border-l-4 border-accent bg-soft/60 px-4 py-3 text-sm text-ink">{issue.text}</blockquote>

          <section aria-labelledby="iss-class" className="rounded-xl border border-line p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="iss-class" className="text-sm font-semibold">
                The class
              </h3>
              <span className="flex gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => openClass(issue.classId)}>
                  <Icon name="play" size={13} /> Recording &amp; full report
                </Button>
              </span>
            </div>
            <p className="mt-1 text-sm">
              {issue.teacher} → {issue.student} · {when(issue.classDate)}
            </p>
            {detail ? (
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-lg bg-soft/60 px-3 py-2">
                  <dt className="text-xs text-muted">Class score</dt>
                  <dd className="mt-0.5">
                    <ScoreBadge value={detail.classScore.total} provisional={detail.classScore.provisional} />
                  </dd>
                </div>
                <div className="rounded-lg bg-soft/60 px-3 py-2">
                  <dt className="text-xs text-muted">Monitor</dt>
                  <dd className="mt-0.5 font-medium">{sub ? `${detail.monitor.name} (reviewed)` : `${detail.monitor.name} (not reviewed yet)`}</dd>
                </div>
              </dl>
            ) : null}
            {sub ? (
              <div className="mt-3 grid gap-1.5 text-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Monitor&apos;s finding</p>
                {ratings.length ? (
                  <p>
                    {ratings.map((r) => `${ratingLabels[r].split(' ')[0]} ${sub.draft.ratings[r]}`).join(' · ')}
                  </p>
                ) : null}
                {negs.length ? <p className="text-danger">Negative signs: {negs.map((n) => negativeSignLabels[n].toLowerCase()).join(', ')}</p> : null}
                {sub.draft.feedback ? <p className="text-muted">“{sub.draft.feedback}”</p> : <p className="text-muted">No feedback written.</p>}
              </div>
            ) : null}
          </section>

          <Field label="Status">
            <Segmented<IssueStatus>
              label="Status"
              value={status}
              onChange={setStatus}
              options={[
                { value: 'open', label: 'Open', tone: 'danger' },
                { value: 'in_progress', label: 'In progress', tone: 'warning' },
                { value: 'resolved', label: 'Resolved', tone: 'success' },
              ]}
            />
          </Field>
          <Field label="Response note" htmlFor="iss-response" hint={status === 'resolved' ? 'Required to resolve. Written to the audit trail.' : 'Written to the audit trail.'} required={status === 'resolved'}>
            <TextArea id="iss-response" label="Response note" value={response} max={500} rows={3} onChange={setResponse} />
          </Field>

          {(
            <section aria-labelledby="iss-contact" className="rounded-xl border border-line p-4">
              <h3 id="iss-contact" className="text-sm font-semibold">
                Contact parent
              </h3>
              {issue.parentContactLog.length ? (
                <ul className="mt-1.5 grid gap-1 text-sm">
                  {issue.parentContactLog.map((at) => (
                    <li key={at} className="flex items-center gap-1.5 text-success">
                      <Icon name="checkCircle" size={14} /> Contacted {when(at)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-muted">Not contacted yet.</p>
              )}
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-xs font-medium">
                  When (leave empty for now)
                  <input type="datetime-local" value={contactAt} onChange={(e) => setContactAt(e.target.value)} className={inputClass} />
                </label>
                <Button variant="secondary" onClick={logContact}>
                  Log contact
                </Button>
              </div>
            </section>
          )}
        </div>
      ) : null}
    </Modal>
  );
}
