'use client';

import { useEffect, useMemo, useState } from 'react';
import { EvidenceTabs } from '@/components/monitor/EvidenceTabs';
import { PlayerCard, mmss } from '@/components/monitor/PlayerCard';
import { ReviewBars } from '@/components/monitor/ReviewScoreCard';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { Segmented } from '@/components/ui/Segmented';
import { Select, TextArea } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { negativeSignLabels, ratingHints, ratingIds, ratingLabels } from '@/lib/monitor/labels';
import type { NegativeSign, RatingId } from '@/lib/monitor/types';
import {
  auditDecisions,
  auditImpact,
  auditInputErrors,
  auditReasonLabels,
  emptyAuditInput,
  ratingsOffIds,
  type AuditInput,
} from '@/lib/admin';
import { useAdmin } from '../AdminContext';
import { ClassEvidence, JumpTo } from '../ClassEvidence';
import { BeforeAfter, hoursText, when } from '../parts';
import { useDetail } from '../useDetail';

export function AuditDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { api, view, run, flash, openClass } = useAdmin();
  const row = view.audits.find((a) => a.id === id);
  const { data: detail } = useDetail(row ? () => api.getClass(row.classId) : null, [row?.classId, row?.status]);
  const [input, setInput] = useState<AuditInput>(emptyAuditInput());
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!id) return;
    setTried(false);
    setInput(view.auditDraft?.auditId === id ? structuredClone(view.auditDraft.input) : emptyAuditInput());
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const sub = detail?.cls.review.submitted ?? null;
  const done = row?.status === 'done' && detail?.cls.audit;
  const shown = done ? detail!.cls.audit!.input : input;
  const cfg = detail ? { scoring: detail.version.config.scoring, monitor: detail.version.config.monitor } : null;
  const decisions = useMemo(() => (detail && sub ? auditDecisions(detail.cls.ms, sub.draft) : []), [detail, sub]);
  const impact = useMemo(() => (detail && cfg && sub ? auditImpact(detail.cls, shown, cfg, detail.cases) : null), [detail, cfg, sub, shown]);
  const errors = detail && sub ? auditInputErrors(detail.cls.ms, sub.draft, input) : [];
  const off = sub && cfg ? ratingsOffIds(sub.draft, shown.ratings, cfg.monitor) : [];
  const reasons = detail ? Object.values(detail.version.config.rejectReasons) : [];

  const setDecision = (key: string, patch: Partial<AuditInput['decisions'][string]>) =>
    setInput((i) => ({ ...i, decisions: { ...i.decisions, [key]: { ...(i.decisions[key] ?? { agree: true }), ...patch } } }));

  const submit = async () => {
    setTried(true);
    if (errors.length || !row) return;
    const r = await run(() => api.submitAudit(row.id, input), 'Audit submitted');
    if (r) {
      flash(row.id);
      onClose();
    }
  };

  const obs = sub?.observation;
  const negs = sub ? (Object.entries(sub.draft.negativeSigns) as [NegativeSign, { at: number | null }][]) : [];

  return (
    <Modal
      open={!!id}
      onClose={onClose}
      variant="drawer"
      size="xl"
      title={row ? `Audit ${row.monitor}'s review` : 'Audit'}
      description={row ? `${row.teacher} → ${row.student} · ${when(row.classDate)} · ${row.reasons.map((r) => auditReasonLabels[r]).join(', ')}` : undefined}
      headerExtra={
        detail ? (
          <Button size="sm" variant="ghost" onClick={() => openClass(detail.cls.id)}>
            Full class report <Icon name="chevronRight" size={14} />
          </Button>
        ) : null
      }
      footer={
        !done && detail ? (
          <>
            {tried && errors.length ? (
              <p role="alert" className="mr-auto text-xs text-danger">
                {errors[0]}
              </p>
            ) : (
              <p className="mr-auto text-xs text-muted">{errors.length ? `${errors.length} item${errors.length === 1 ? '' : 's'} left` : 'Ready to submit'}</p>
            )}
            <Button onClick={onClose}>Later</Button>
            <Button variant="primary" onClick={submit} aria-disabled={errors.length > 0 || undefined} className={cn(errors.length && 'opacity-60')}>
              <Icon name="send" size={16} /> Submit audit
            </Button>
          </>
        ) : undefined
      }
    >
      {!detail || !sub || !cfg ? (
        <p className="text-sm text-muted">{detail && !sub ? 'This class has no review yet.' : 'Loading…'}</p>
      ) : (
        <ClassEvidence detail={detail} now={view.now}>
          <div className="grid items-start gap-5 lg:grid-cols-2">
            {/* Left: the evidence. */}
            <div className="grid min-w-0 gap-4">
              <div id="admin-player">
                <PlayerCard devSpeeds={false} />
              </div>
              <section aria-labelledby="presence" className="rounded-xl border border-line p-4">
                <h3 id="presence" className="text-sm font-semibold">
                  Monitor&apos;s presence log
                  <span className="ml-1.5 text-xs font-normal text-muted">(silent, admin only)</span>
                </h3>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-muted">Live minutes</dt>
                    <dd className="font-semibold tabular-nums">{Math.round(obs?.liveMinutes ?? 0)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Recording played</dt>
                    <dd className="font-semibold tabular-nums">{Math.round((obs?.watched ?? []).reduce((s, w) => s + w.to - w.from, 0))} min</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Joined live</dt>
                    <dd className="font-semibold">{obs?.liveJoinedAt ? when(new Date(obs.liveJoinedAt).toISOString(), { hour: 'numeric', minute: '2-digit' }) : 'No'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Submitted</dt>
                    <dd className="font-semibold">
                      {hoursText((sub.submittedAt - (new Date(detail.cls.ms.session.schedule.startAt).getTime() + 30 * 60_000)) / 3_600_000)} after
                    </dd>
                  </div>
                </dl>
                {obs?.lastPlayedAt && sub.submittedAt - obs.lastPlayedAt < cfg.monitor.warnings.veryQuickMinutes * 60_000 ? (
                  <Chip tone="warning" size="sm" icon="alert" className="mt-2">
                    Submitted less than {cfg.monitor.warnings.veryQuickMinutes} min after stopping the recording
                  </Chip>
                ) : null}
                {negs.length ? (
                  <ul className="mt-3 grid gap-1 text-sm">
                    {negs.map(([k, v]) => (
                      <li key={k} className="flex items-center justify-between gap-2">
                        <span>Negative sign: {negativeSignLabels[k].toLowerCase()}</span>
                        {v.at !== null ? <JumpTo minute={v.at} label={`Jump to ${mmss(v.at)}`} /> : <span className="text-xs text-muted">no time</span>}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
              <EvidenceTabs onComponent={() => openClass(detail.cls.id)} />
            </div>

            {/* Right: agree or overturn. */}
            <div className="grid min-w-0 gap-4 lg:sticky lg:top-0">
              <section aria-labelledby="impact" className="rounded-card bg-ink p-4 text-white">
                <h3 id="impact" className="text-xs font-semibold uppercase tracking-wide text-white/70">
                  Impact {done ? '' : '(live preview)'}
                </h3>
                {impact ? (
                  <dl className="mt-2 grid grid-cols-3 gap-3 text-sm">
                    <div>
                      <dt className="text-xs text-white/70">Monitor accuracy</dt>
                      <dd className="mt-0.5 text-lg [&_.text-ink]:text-white [&_.text-muted]:text-white/50">
                        <BeforeAfter before={impact.before.accuracy} after={impact.after.accuracy} label="Monitor accuracy" digits={1} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-white/70">Review quality</dt>
                      <dd className="mt-0.5 text-lg [&_.text-ink]:text-white [&_.text-muted]:text-white/50">
                        <BeforeAfter before={impact.before.review.total} after={impact.after.review.total} label="Review quality" />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-white/70">Teacher class score</dt>
                      <dd className="mt-0.5 text-lg [&_.text-ink]:text-white [&_.text-muted]:text-white/50">
                        <BeforeAfter before={impact.before.classScore.total} after={impact.after.classScore.total} label="Teacher class score" />
                      </dd>
                    </div>
                  </dl>
                ) : null}
                {impact ? (
                  <div className="mt-3 rounded-lg bg-white/95 p-2.5 text-ink">
                    <ReviewBars components={impact.after.review.components} />
                  </div>
                ) : null}
              </section>

              <section aria-labelledby="decisions" className="rounded-xl border border-line p-4">
                <h3 id="decisions" className="text-sm font-semibold">
                  Decisions <span className="font-normal text-muted">({decisions.length})</span>
                </h3>
                {decisions.length ? (
                  <ul className="mt-2 grid gap-3">
                    {decisions.map((d) => {
                      const a = shown.decisions[d.key];
                      const overturn = a && !a.agree;
                      return (
                        <li key={d.key} className={cn('rounded-lg border p-3', overturn ? 'border-danger/40 bg-danger-soft/30' : 'border-line')}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-medium">{d.label}</p>
                              <p className="text-xs text-muted">Monitor: {d.monitorLabel}</p>
                            </div>
                            <Segmented<'agree' | 'overturn'>
                              size="sm"
                              label={`Agree or overturn: ${d.label}`}
                              disabled={!!done}
                              value={a ? (a.agree ? 'agree' : 'overturn') : undefined}
                              onChange={(v) => setDecision(d.key, v === 'agree' ? { agree: true, correct: undefined, reason: undefined } : { agree: false, correct: d.options[0]?.value })}
                              options={[
                                { value: 'agree', label: 'Agree', icon: 'thumbUp', tone: 'success' },
                                { value: 'overturn', label: 'Overturn', icon: 'thumbDown', tone: 'danger' },
                              ]}
                            />
                          </div>
                          {overturn ? (
                            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                              <label className="grid gap-1 text-xs font-medium">
                                Correct decision
                                <Select disabled={!!done} value={a.correct ?? ''} onChange={(e) => setDecision(d.key, { correct: e.target.value })}>
                                  {d.options.map((o) => (
                                    <option key={o.value} value={o.value}>
                                      {o.label}
                                    </option>
                                  ))}
                                </Select>
                              </label>
                              <label className="grid gap-1 text-xs font-medium">
                                Reason
                                <Select
                                  disabled={!!done}
                                  invalid={tried && !a.reason?.trim()}
                                  value={reasons.includes(a.reason ?? '') ? a.reason : a.reason ? '__other' : ''}
                                  onChange={(e) => setDecision(d.key, { reason: e.target.value === '__other' ? ' ' : e.target.value })}
                                >
                                  <option value="">Pick a reason…</option>
                                  {reasons.filter((r) => r !== 'Other').map((r) => (
                                    <option key={r} value={r}>
                                      {r}
                                    </option>
                                  ))}
                                  <option value="__other">Other…</option>
                                </Select>
                              </label>
                              {a.reason !== undefined && !reasons.includes(a.reason) ? (
                                <input
                                  aria-label="Other reason"
                                  disabled={!!done}
                                  className="h-9 rounded-[10px] border border-line-strong bg-card px-3 text-sm sm:col-span-2"
                                  placeholder="Write the reason"
                                  value={a.reason.trimStart()}
                                  onChange={(e) => setDecision(d.key, { reason: e.target.value || ' ' })}
                                />
                              ) : null}
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-muted">The monitor made no decisions in this class — only ratings to check.</p>
                )}
              </section>

              {Object.keys(sub.draft.ratings).length ? (
                <section aria-labelledby="ratings" className="rounded-xl border border-line p-4">
                  <h3 id="ratings" className="text-sm font-semibold">
                    Your ratings
                  </h3>
                  <p className="text-xs text-muted">
                    Watch the class and give your own 1–5. Ratings {cfg.monitor.accuracy.ratingDiffThreshold}+ points from the monitor&apos;s are flagged (−
                    {cfg.monitor.accuracy.ratingDiffPenalty} Accuracy each).
                  </p>
                  <ul className="mt-2 grid gap-2.5">
                    {ratingIds.map((r: RatingId) => {
                      const m = sub.draft.ratings[r];
                      if (typeof m !== 'number') return null;
                      const isOff = off.includes(r);
                      return (
                        <li key={r} className="grid gap-1.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                          <div className="min-w-0">
                            <p className="text-sm">{ratingLabels[r]}</p>
                            <p className="text-xs text-muted">
                              Monitor gave <span className="font-semibold text-ink">{m}</span>
                              {isOff ? (
                                <Chip tone="danger" size="sm" className="ml-1.5">
                                  {Math.abs((shown.ratings[r] ?? m) - m)} points off
                                </Chip>
                              ) : null}
                            </p>
                          </div>
                          <Segmented<number>
                            size="sm"
                            label={`Your rating: ${ratingLabels[r]}`}
                            disabled={!!done}
                            value={shown.ratings[r]}
                            onChange={(v) => setInput((i) => ({ ...i, ratings: { ...i.ratings, [r]: v } }))}
                            options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n), tone: isOff && shown.ratings[r] === n ? 'danger' : 'accent' }))}
                          />
                          <p className="text-[11px] text-muted sm:col-span-2">1 · {ratingHints[r][1]} — 5 · {ratingHints[r][5]}</p>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}

              <section className="grid gap-3 rounded-xl border border-line p-4">
                <label className="flex items-start gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    disabled={!!done}
                    checked={shown.missedRedFlag}
                    onChange={(e) => setInput((i) => ({ ...i, missedRedFlag: e.target.checked }))}
                    className="mt-0.5 h-4 w-4 accent-[var(--danger)]"
                  />
                  <span>
                    <span className="font-medium">I found a red flag the monitor missed</span>
                    <span className="block text-xs text-muted">
                      Sets the monitor&apos;s Accuracy to {cfg.monitor.accuracy.redFlagErrorScore} and the class score to {cfg.monitor.redFlagConfirmedClassScore}.
                    </span>
                  </span>
                </label>
                <TextArea label="Audit note (optional)" placeholder="Audit note (optional)" value={shown.note} max={300} rows={2} onChange={(note) => setInput((i) => ({ ...i, note }))} />
              </section>

              {done ? (
                <p role="status" className="flex items-center gap-2 rounded-xl bg-success-soft px-4 py-3 text-sm text-success">
                  <Icon name="checkCircle" size={18} /> Audit submitted {detail.cls.audit ? when(detail.cls.audit.at) : ''}.
                </p>
              ) : null}
            </div>
          </div>
        </ClassEvidence>
      )}
    </Modal>
  );
}
