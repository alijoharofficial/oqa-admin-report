'use client';

import { useEffect, useState } from 'react';
import { ComponentBars } from '@/components/report/ComponentBars';
import { ScoreRing } from '@/components/report/ScoreRing';
import { EvidenceTabs } from '@/components/monitor/EvidenceTabs';
import { PlayerCard, mmss } from '@/components/monitor/PlayerCard';
import { ReviewBars } from '@/components/monitor/ReviewScoreCard';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { Select, TextArea } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { attendanceLabels, attendanceOptions, componentLabels } from '@/lib/report/labels';
import { minuteLabel, signed } from '@/lib/report/time';

import {
  monitorSignalLabels,
  negativeSignLabels,
  ratingIds,
  ratingLabels,
  recommendationLabels,
  redFlagKindLabels,
} from '@/lib/monitor/labels';
import type { NegativeSign } from '@/lib/monitor/types';
import type { AttendanceStatus, ComponentId, SignalId } from '@/lib/report/types';
import { auditDecisions } from '@/lib/admin/auditDecisions';
import type { TrailRole } from '@/lib/admin/types';
import type { ClassDetail } from '@/lib/data/adminApi';
import { useAdmin } from './AdminContext';
import { ClassEvidence, JumpTo } from './ClassEvidence';
import { AdminInfoTip, Field, ScoreBadge, when } from './parts';
import { bucketChip } from './tabs/ReviewsTab';
import { decisionChip } from './tabs/RedFlagsTab';
import { useDetail } from './useDetail';

const roleStyle: Record<TrailRole, { dot: string; label: string }> = {
  system: { dot: 'bg-locked', label: 'System' },
  teacher: { dot: 'bg-accent', label: 'Teacher' },
  monitor: { dot: 'bg-warn', label: 'Monitor' },
  admin: { dot: 'bg-danger', label: 'Admin' },
};

function Box({ title, info, children, className }: { title: string; info?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-card border border-line bg-card p-4 shadow-card sm:p-5', className)}>
      <h3 className="mb-3 flex items-center gap-1.5 font-serif text-lg font-semibold">
        {title}
        {info}
      </h3>
      {children}
    </section>
  );
}

function ClassFacts({ d }: { d: ClassDetail }) {
  const s = d.cls.ms.session;
  const o = d.cls.overrides;
  const eff = d.classScore.result.attendance;
  return (
    <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
      {[
        ['System attendance', attendanceLabels[s.autoAttendance]],
        ['Final attendance', `${attendanceLabels[eff]}${o.attendance ? ' (admin)' : ''}`],
        ['Paid', `${d.classScore.paid ? 'Yes' : 'No'}${o.paid ? ' (admin)' : ''}`],
        ['Config version', `v${d.version.version}`],
      ].map(([l, v]) => (
        <div key={l} className="rounded-xl bg-soft/60 px-3 py-2.5">
          <dt className="text-xs text-muted">{l}</dt>
          <dd className="mt-0.5 font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function ScoreReceipt({ d }: { d: ClassDetail }) {
  const [open, setOpen] = useState<ComponentId | null>(null);
  const r = d.classScore.result;
  const comp = r.components.find((c) => c.id === open);
  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-4">
        <ScoreRing value={d.classScore.total} size={96} ariaLabel={`Class score ${d.classScore.total?.toFixed(2) ?? 'not scored'}`} />
        <div className="min-w-0 flex-1 text-sm">
          {d.classScore.redFlagConfirmed ? (
            <Chip tone="danger" icon="flag" wrap>
              Confirmed red flag: class score set to {d.version.config.monitor.redFlagConfirmedClassScore} (engine score {r.total?.toFixed(2)})
            </Chip>
          ) : null}
          {d.classScore.provisional ? <p className="mt-1 text-warn-ink">Provisional — the review isn&apos;t final yet.</p> : <p className="mt-1 text-success">Final</p>}
          <p className="text-xs text-muted">Teacher&apos;s own provisional: {d.teacherScore.total?.toFixed(2) ?? 'N/A'}</p>
        </div>
      </div>
      {r.components.length ? <ComponentBars components={r.components} onOpen={(id) => setOpen(open === id ? null : id)} /> : <p className="text-sm text-muted">{r.notScoredReason}</p>}
      {comp ? (
        <dl className="grid gap-1 rounded-xl border border-line p-3 text-sm tabular-nums">
          <p className="mb-1 font-medium">{componentLabels[comp.id]}</p>
          {comp.deductions.length ? (
            comp.deductions.map((x, i) => (
              <div key={i} className="flex justify-between gap-3">
                <dt className="min-w-0">
                  {x.label}
                  {x.at !== undefined ? <span className="text-muted"> · {minuteLabel(x.at)}</span> : null}
                </dt>
                <dd className="shrink-0 text-danger">{signed(x.points)}</dd>
              </div>
            ))
          ) : (
            <p className="text-success">No deductions</p>
          )}
          <div className="mt-1 flex justify-between border-t border-line pt-1.5 font-medium">
            <dt>
              {comp.score.toFixed(2)} × {Math.round(comp.weight * 100)}%
            </dt>
            <dd>{comp.weighted.toFixed(2)}</dd>
          </div>
        </dl>
      ) : null}
    </div>
  );
}

function MonitorReviewSummary({ d }: { d: ClassDetail }) {
  const sub = d.cls.review.submitted;
  if (!sub)
    return (
      <p className="text-sm text-muted">
        Not reviewed yet · with {d.monitor.name}{' '}
        <Chip tone={bucketChip[d.bucket].tone} size="sm">
          {bucketChip[d.bucket].label}
        </Chip>
      </p>
    );
  const dr = sub.draft;
  const decisions = auditDecisions(d.cls.ms, dr);
  const audit = d.cls.audit;
  return (
    <div className="grid gap-3 text-sm">
      <p className="text-muted">
        By {d.cls.review.byAdmin ? 'Admin (review myself)' : d.monitor.name} · {when(new Date(sub.submittedAt).toISOString())}
      </p>
      {decisions.length ? (
        <ul className="grid gap-1">
          {decisions.map((x) => {
            const a = audit?.input.decisions[x.key];
            return (
              <li key={x.key} className="flex flex-wrap items-center justify-between gap-2">
                <span>{x.label}</span>
                <span className="flex items-center gap-1">
                  <Chip tone="neutral" size="sm">
                    {x.monitorLabel}
                  </Chip>
                  {a && !a.agree ? (
                    <Chip tone="danger" size="sm">
                      Admin: {x.options.find((o) => o.value === a.correct)?.label}
                    </Chip>
                  ) : a ? (
                    <Chip tone="success" size="sm">
                      Admin agrees
                    </Chip>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {ratingIds.some((r) => dr.ratings[r]) ? (
        <ul className="grid gap-0.5">
          {ratingIds.map((r) =>
            dr.ratings[r] ? (
              <li key={r} className="flex justify-between gap-2">
                <span className="text-muted">{ratingLabels[r]}</span>
                <span className="tabular-nums">
                  {dr.ratings[r]}
                  {audit?.input.ratings[r] !== undefined && audit.input.ratings[r] !== dr.ratings[r] ? <span className="ml-1 text-accent">(admin {audit.input.ratings[r]})</span> : null}
                </span>
              </li>
            ) : null,
          )}
        </ul>
      ) : null}
      {Object.keys(dr.negativeSigns).length ? (
        <ul className="grid gap-0.5">
          {(Object.entries(dr.negativeSigns) as [NegativeSign, { at: number | null }][]).map(([k, v]) => (
            <li key={k} className="flex items-center justify-between gap-2 text-danger">
              Negative sign: {negativeSignLabels[k].toLowerCase()}
              {v.at !== null ? <JumpTo minute={v.at} label={`Jump to ${mmss(v.at)}`} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {dr.falseDetections.length ? <p className="text-muted">False detections: {dr.falseDetections.map((x: SignalId) => monitorSignalLabels[x].toLowerCase()).join(', ')}</p> : null}
      {dr.recommendation !== 'none' ? <p>Recommendation: {recommendationLabels[dr.recommendation]}</p> : null}
      <div className="rounded-lg bg-soft/60 px-3 py-2">
        <p className="text-xs text-muted">Feedback to teacher</p>
        <p>{dr.feedback || '—'}</p>
      </div>
      {dr.adminNote ? (
        <div className="rounded-lg bg-danger-soft/50 px-3 py-2">
          <p className="text-xs text-danger">Note to admin</p>
          <p>{dr.adminNote}</p>
        </div>
      ) : null}
    </div>
  );
}

function AdminActions({ d, reload }: { d: ClassDetail; reload: () => Promise<void> }) {
  const { api, run, openPanel, flash } = useAdmin();
  const [att, setAtt] = useState<AttendanceStatus | ''>('');
  const [paid, setPaid] = useState<'' | 'yes' | 'no'>('');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  useEffect(() => {
    setAtt('');
    setPaid('');
    setReason('');
    setTried(false);
  }, [d.cls.id]);
  const save = async () => {
    setTried(true);
    if (!reason.trim() || (!att && !paid)) return;
    const r = await run(() => api.overrideClass(d.cls.id, { attendance: att || undefined, paid: paid ? paid === 'yes' : undefined, reason }), 'Override saved');
    if (r) {
      flash(d.cls.id);
      setAtt('');
      setPaid('');
      setReason('');
      setTried(false);
      await reload();
    }
  };
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Override attendance" htmlFor="ov-att">
          <Select id="ov-att" value={att} onChange={(e) => setAtt(e.target.value as AttendanceStatus | '')}>
            <option value="">No change</option>
            {[...attendanceOptions, 'teacher_absent' as const].map((s) => (
              <option key={s} value={s}>
                {attendanceLabels[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Override pay" htmlFor="ov-paid">
          <Select id="ov-paid" value={paid} onChange={(e) => setPaid(e.target.value as '' | 'yes' | 'no')}>
            <option value="">No change</option>
            <option value="yes">Paid</option>
            <option value="no">Not paid</option>
          </Select>
        </Field>
      </div>
      <Field label="Reason" htmlFor="ov-reason" required hint="Logged in the audit trail.">
        <TextArea id="ov-reason" label="Reason for override" value={reason} max={200} rows={2} invalid={tried && !reason.trim()} onChange={setReason} />
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        {d.cls.review.submitted && !d.cls.review.byAdmin ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              const r = await run(() => api.requestAudit(d.cls.id), 'Audit opened');
              if (r) openPanel({ type: 'audit', id: r.item.id });
            }}
          >
            <Icon name="pencil" size={14} /> Change a decision (admin audit)
          </Button>
        ) : null}
        <Button variant="primary" size="sm" onClick={save} disabled={!att && !paid}>
          Save override
        </Button>
      </div>
    </div>
  );
}

function AuditTrail({ d }: { d: ClassDetail }) {
  const items = [...d.cls.trail].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <ol className="relative grid gap-3 border-l border-line pl-4">
      {items.map((e, i) => (
        <li key={i} className="relative text-sm">
          <span className={cn('absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-card', roleStyle[e.role].dot)} aria-hidden />
          <p>
            <span className="font-medium">{e.field}</span> <span className="text-muted">→</span> {e.value}
          </p>
          {e.note ? <p className="text-xs text-muted">“{e.note}”</p> : null}
          <p className="text-xs text-muted">
            {roleStyle[e.role].label} · {e.who} · {when(e.at)}
          </p>
        </li>
      ))}
    </ol>
  );
}

/** One full-screen modal with the complete picture of a class, opened from anywhere. */
export function ClassReportModal({ classId, onClose }: { classId: string | null; onClose: () => void }) {
  const { api, view } = useAdmin();
  const { data: d, reload } = useDetail(classId ? () => api.getClass(classId) : null, [classId, view]);
  const ready = d && d.cls.id === classId;
  return (
    <Modal
      open={!!classId}
      onClose={onClose}
      size="full"
      title={ready ? `${d.teacher.name} → ${d.student.name}` : 'Class report'}
      description={
        ready ? `Class ${d.cls.id} · ${when(d.cls.ms.session.schedule.startAt, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · ${d.student.level} · parent: ${d.student.parent}` : undefined
      }
      headerExtra={
        ready ? (
          <span className="hidden items-center gap-1.5 sm:flex">
            <ScoreBadge value={d.classScore.total} provisional={d.classScore.provisional} />
            {d.cases.map((c) => (
              <Chip key={c.id} tone="danger" size="sm" icon="flag">
                {redFlagKindLabels[c.kind]}
              </Chip>
            ))}
          </span>
        ) : null
      }
    >
      {ready ? (
        <ClassEvidence detail={d} now={view.now}>
          <div className="mx-auto grid max-w-7xl gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="grid min-w-0 content-start gap-5">
              <ClassFacts d={d} />
              <div id="admin-player">
                <PlayerCard devSpeeds={false} />
              </div>
              {d.cases.length ? (
                <Box title="Red flags">
                  <ul className="grid gap-2 text-sm">
                    {d.cases.map((c) => {
                      const f = d.cls.ms.redFlags.find((x) => x.id === c.flagId)!;
                      const dec = c.adminDecision ?? (d.cls.review.submitted?.draft.redFlags[c.flagId]?.verdict === 'confirm' ? 'confirmed' : d.cls.review.submitted?.draft.redFlags[c.flagId]?.verdict === 'reject' ? 'rejected' : 'pending');
                      return (
                        <li key={c.id} className="rounded-lg bg-danger-soft/40 px-3 py-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium">{redFlagKindLabels[c.kind]}</span>
                            <span className="flex items-center gap-1">
                              <Chip tone={decisionChip[dec].tone} size="sm">
                                {decisionChip[dec].label}
                              </Chip>
                              <JumpTo minute={f.at} label={`Play ${mmss(f.at)}`} pulse={`flag-${f.id}`} />
                            </span>
                          </div>
                          <p className="mt-1 text-muted">{f.excerpt}</p>
                        </li>
                      );
                    })}
                  </ul>
                </Box>
              ) : null}
              <EvidenceTabs onComponent={() => undefined} />
            </div>
            <div className="grid min-w-0 content-start gap-5">
              <Box title="Teacher class score">
                <ScoreReceipt d={d} />
              </Box>
              <Box title="Monitor review">
                {d.reviewQuality ? (
                  <div className="mb-4 flex items-center gap-4">
                    <ScoreRing value={d.reviewQuality.total} size={76} thresholds={d.version.config.monitor.ring} ariaLabel={`Monitor review quality ${d.reviewQuality.total.toFixed(2)}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted">Review quality {d.reviewQuality.pendingAudit ? '· accuracy pending audit' : ''}</p>
                      <ReviewBars components={d.reviewQuality.components} withInfo />
                    </div>
                  </div>
                ) : null}
                <MonitorReviewSummary d={d} />
              </Box>
              <Box title="Admin actions">
                <AdminActions d={d} reload={reload} />
              </Box>
              <Box title="Audit trail" info={<AdminInfoTip id="auditTrail" label="the audit trail" />}>
                <AuditTrail d={d} />
              </Box>
            </div>
          </div>
        </ClassEvidence>
      ) : (
        <p className="text-sm text-muted">Loading…</p>
      )}
    </Modal>
  );
}
