'use client';

import { useEffect, useState } from 'react';
import { PlayerCard } from '@/components/monitor/PlayerCard';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { Segmented } from '@/components/ui/Segmented';
import { TextArea } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { redFlagActionLabels, redFlagKindLabels, redFlagSourceLabels, severityLabels } from '@/lib/monitor/labels';
import { adminFlagActionLabels, classScore, monitorFlagDecision, redFlagActionErrors, type RedFlagActionInput } from '@/lib/admin';
import type { AdminFlagAction, ParentContacted } from '@/lib/admin/types';
import { mmss } from '@/components/monitor/PlayerCard';
import { useAdmin } from '../AdminContext';
import { ClassEvidence } from '../ClassEvidence';
import { BeforeAfter, Field, inputClass, when } from '../parts';
import { decisionChip, flagStatusChip } from '../tabs/RedFlagsTab';
import { useDetail } from '../useDetail';

const actionIds: AdminFlagAction[] = ['warning', 'call_parent', 'suspend', 'remove_from_student', 'no_action'];

export function RedFlagDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { api, view, run, openClass, flash } = useAdmin();
  const row = view.redFlags.find((r) => r.id === id);
  const { data: detail, reload } = useDetail(row ? () => api.getClass(row.classId) : null, [row?.classId]);
  const c = detail?.cases.find((x) => x.id === id);
  const flag = detail?.cls.ms.redFlags.find((f) => f.id === c?.flagId);

  const [form, setForm] = useState<RedFlagActionInput>({ actions: [], parentContacted: null, parentContactedAt: null, note: '', overturnTo: null, close: false });
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (!c) return;
    setForm({ actions: c.actions, parentContacted: c.parentContacted, parentContactedAt: c.parentContactedAt, note: c.adminNote, overturnTo: null, close: false });
    setTried(false);
  }, [c?.id, c?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const monitorDecision = detail && c ? monitorFlagDecision(detail.cls, c.flagId) : 'pending';
  const monitorVerdict = detail?.cls.review.submitted?.draft.redFlags[c?.flagId ?? ''];
  const cfg = detail ? { scoring: detail.version.config.scoring, monitor: detail.version.config.monitor } : null;
  const effective = c?.adminDecision ?? monitorDecision;
  const after = form.overturnTo ?? effective;
  const scoreBefore = detail ? detail.classScore.total : null;
  const scoreAfter = detail && cfg ? classScore(detail.cls, cfg, { cases: detail.cases, redFlagConfirmed: after === 'confirmed' }).total : null;
  const closed = c?.status === 'closed';
  const errors = redFlagActionErrors({ ...form, close: true });

  const save = async (close: boolean) => {
    setTried(true);
    const input = { ...form, close };
    if (redFlagActionErrors(input).length || !c) return;
    const r = await run(() => api.actOnRedFlag(c.id, input), close ? 'Red flag closed' : 'Action saved');
    if (r) {
      flash(c.id);
      await reload();
      if (close) onClose();
    }
  };
  const toggle = (a: AdminFlagAction) =>
    setForm((f) => ({
      ...f,
      actions: f.actions.includes(a) ? f.actions.filter((x) => x !== a) : a === 'no_action' ? ['no_action'] : [...f.actions.filter((x) => x !== 'no_action'), a],
    }));

  return (
    <Modal
      open={!!id}
      onClose={onClose}
      variant="drawer"
      size="lg"
      title={c ? `Red flag: ${redFlagKindLabels[c.kind]}` : 'Red flag'}
      description={row ? `${row.teacher} → ${row.student} · detected ${when(row.detectedAt)}` : undefined}
      footer={
        detail && c && !closed ? (
          <>
            {tried && errors.length ? (
              <p role="alert" className="mr-auto text-xs text-danger">
                {errors[0]}
              </p>
            ) : null}
            <Button onClick={() => save(false)}>Save action</Button>
            <Button variant="danger" onClick={() => save(true)}>
              <Icon name="check" size={16} /> Close red flag
            </Button>
          </>
        ) : undefined
      }
    >
      {!detail || !c || !flag ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : (
        <ClassEvidence detail={detail} now={view.now} seekTo={{ minute: flag.at, pulse: `flag-${flag.id}` }}>
          <div className="grid gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone={flagStatusChip[c.status].tone}>{flagStatusChip[c.status].label}</Chip>
              <Chip tone="neutral">At {mmss(flag.at)} in class</Chip>
              <Chip tone="neutral">From {flag.sources.map((s) => redFlagSourceLabels[s]).join(' + ')}</Chip>
              <Button size="sm" variant="ghost" onClick={() => openClass(detail.cls.id)} className="ml-auto">
                Full class report <Icon name="chevronRight" size={14} />
              </Button>
            </div>

            <div id="admin-player">
              <PlayerCard devSpeeds={false} />
            </div>

            <section aria-labelledby="rf-excerpt" className="rounded-xl border border-danger/20 bg-danger-soft/50 p-4">
              <h3 id="rf-excerpt" className="text-xs font-semibold uppercase tracking-wide text-danger">
                {flag.sources.includes('chat') ? 'Chat' : 'Transcript'} excerpt
              </h3>
              <p className="mt-1.5 text-sm text-ink">{flag.excerpt}</p>
            </section>

            <section aria-labelledby="rf-monitor" className="rounded-xl border border-line p-4">
              <h3 id="rf-monitor" className="text-sm font-semibold">
                Monitor&apos;s decision
              </h3>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <Chip tone={decisionChip[monitorDecision].tone}>{decisionChip[monitorDecision].label}</Chip>
                {monitorVerdict?.severity ? <Chip tone="neutral">Severity: {severityLabels[monitorVerdict.severity]}</Chip> : null}
                {monitorVerdict?.action ? <Chip tone="neutral">Suggested: {redFlagActionLabels[monitorVerdict.action]}</Chip> : null}
                <span className="text-muted">by {detail.monitor.name}</span>
              </div>
              {detail.cls.review.submitted?.draft.adminNote ? (
                <p className="mt-2 rounded-lg bg-soft/70 px-3 py-2 text-sm">
                  <span className="font-medium">Note to admin:</span> {detail.cls.review.submitted.draft.adminNote}
                </p>
              ) : null}
              {c.adminDecision ? (
                <p className="mt-2 text-sm text-accent">
                  You overturned this to <strong>{c.adminDecision}</strong>.
                </p>
              ) : null}
            </section>

            {closed ? (
              <section className="rounded-xl bg-success-soft p-4 text-sm text-success">
                <p className="font-semibold">Closed {c.updatedAt ? when(c.updatedAt) : ''}</p>
                <p className="mt-1 text-ink">{c.actions.map((a) => adminFlagActionLabels[a]).join(', ')}</p>
                <p className="mt-1 text-ink">{c.adminNote}</p>
              </section>
            ) : (
              <section aria-labelledby="rf-form" className="grid gap-4">
                <h3 id="rf-form" className="font-serif text-lg font-semibold">
                  Your action
                </h3>

                {monitorDecision !== 'pending' ? (
                  <div className={cn('rounded-xl border p-3.5', form.overturnTo ? 'border-danger/40 bg-danger-soft/40' : 'border-line')}>
                    <label className="flex items-start gap-2.5 text-sm">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 accent-[var(--danger)]"
                        checked={!!form.overturnTo}
                        onChange={(e) => setForm((f) => ({ ...f, overturnTo: e.target.checked ? (effective === 'rejected' ? 'confirmed' : 'rejected') : null }))}
                      />
                      <span>
                        <span className="font-medium">
                          {effective === 'rejected' ? 'Overturn to Confirmed — it really happened' : 'Overturn to Rejected — false alarm'}
                        </span>
                        <span className="block text-xs text-muted">
                          {effective === 'rejected'
                            ? `Counts as a monitor accuracy error (Accuracy = ${detail.version.config.monitor.accuracy.redFlagErrorScore}) and sets the class score to ${detail.version.config.monitor.redFlagConfirmedClassScore}.`
                            : `Counts as an overturned decision (−${detail.version.config.monitor.accuracy.overturnedPenalty} Accuracy) and restores the class score.`}
                        </span>
                      </span>
                    </label>
                    <p className="mt-2 pl-6 text-sm">
                      Class score <BeforeAfter before={scoreBefore} after={scoreAfter} label="Class score" />
                    </p>
                  </div>
                ) : null}

                <fieldset>
                  <legend className="mb-1.5 text-sm font-medium">
                    Action <span className="text-danger">*</span>
                  </legend>
                  <div className="flex flex-wrap gap-1.5">
                    {actionIds.map((a) => {
                      const on = form.actions.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          onClick={() => toggle(a)}
                          className={cn(
                            'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition hover:-translate-y-px',
                            on ? (a === 'no_action' ? 'border-ink bg-ink text-white' : 'border-danger bg-danger text-white') : 'border-line-strong bg-card text-ink hover:bg-soft',
                          )}
                        >
                          {on ? <Icon name="check" size={14} /> : null}
                          {adminFlagActionLabels[a]}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Parent contacted?">
                    <Segmented<ParentContacted>
                      label="Parent contacted?"
                      value={form.parentContacted ?? undefined}
                      onChange={(v) => setForm((f) => ({ ...f, parentContacted: v, parentContactedAt: v === 'yes' ? f.parentContactedAt ?? new Date(view.now).toISOString() : null }))}
                      options={[
                        { value: 'yes', label: 'Yes', tone: 'success' },
                        { value: 'no', label: 'No', tone: 'warning' },
                        { value: 'not_needed', label: 'Not needed' },
                      ]}
                    />
                  </Field>
                  {form.parentContacted === 'yes' ? (
                    <Field label="When" htmlFor="rf-contacted-at" required>
                      <input
                        id="rf-contacted-at"
                        type="datetime-local"
                        className={inputClass}
                        value={form.parentContactedAt ? toLocalInput(form.parentContactedAt) : ''}
                        onChange={(e) => setForm((f) => ({ ...f, parentContactedAt: e.target.value ? fromLocalInput(e.target.value) : null }))}
                      />
                    </Field>
                  ) : null}
                </div>

                <Field label="Admin note" htmlFor="rf-note" required hint="Only admins see this. Written to the audit trail.">
                  <TextArea id="rf-note" label="Admin note" value={form.note} max={500} rows={3} invalid={tried && !form.note.trim()} onChange={(note) => setForm((f) => ({ ...f, note }))} />
                </Field>
              </section>
            )}
          </div>
        </ClassEvidence>
      )}
    </Modal>
  );
}

/** datetime-local works in local wall time; admin works in Karachi time (UTC+5, no DST). */
function toLocalInput(iso: string): string {
  return new Date(new Date(iso).getTime() + 5 * 3_600_000).toISOString().slice(0, 16);
}
function fromLocalInput(v: string): string {
  return new Date(new Date(`${v}:00Z`).getTime() - 5 * 3_600_000).toISOString();
}
