'use client';

import { useState } from 'react';
import { ComponentBars } from '@/components/report/ComponentBars';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { Select, TextArea } from '@/components/ui/Field';
import { qualityWarningHints, qualityWarningLabels } from '@/lib/monitor';
import type { ComponentId, ComponentResult } from '@/lib/report/types';
import { useAdmin } from '../AdminContext';
import { ScoreBadge, when } from '../parts';
import { useDetail } from '../useDetail';

function NoteForm({ onSave }: { onSave: (text: string) => Promise<unknown> }) {
  const [text, setText] = useState('');
  return (
    <div className="grid gap-2">
      <TextArea label="Add admin note" placeholder="Add an admin note…" value={text} max={300} rows={2} onChange={setText} />
      <div className="flex justify-end">
        <Button
          size="sm"
          variant="secondary"
          disabled={!text.trim()}
          onClick={async () => {
            await onSave(text);
            setText('');
          }}
        >
          Add note
        </Button>
      </div>
    </div>
  );
}

function Notes({ notes }: { notes: { text: string; by: string; at: string }[] }) {
  if (!notes.length) return <p className="text-sm text-muted">No notes yet.</p>;
  return (
    <ul className="grid gap-2">
      {[...notes].reverse().map((n, i) => (
        <li key={i} className="rounded-lg bg-soft/60 px-3 py-2 text-sm">
          {n.text}
          <span className="mt-0.5 block text-xs text-muted">
            {n.by} · {when(n.at)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A larger history chart: one dot per class, 1–5. */
function HistoryChart({ points, label, bands }: { points: { score: number; missed?: boolean }[]; label: string; bands: { green: number; amber: number } }) {
  if (points.length < 2) return <p className="text-sm text-muted">Not enough history yet.</p>;
  const w = 560;
  const h = 120;
  const x = (i: number) => 8 + (i / (points.length - 1)) * (w - 16);
  const y = (v: number) => h - 8 - ((v - 1) / 4) * (h - 16);
  const color = (v: number) => (v >= bands.green ? 'var(--success)' : v >= bands.amber ? 'var(--warning)' : 'var(--danger)');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((v) => (
        <g key={v}>
          <line x1={0} x2={w} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeDasharray={v === 5 || v === 1 ? undefined : '3 4'} />
          <text x={w - 2} y={y(v) - 2} textAnchor="end" fontSize={9} fill="var(--text-muted)">
            {v}
          </text>
        </g>
      ))}
      <path d={points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.score)}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth={1.5} opacity={0.5} />
      {points.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.score)} r={p.missed ? 4 : 3} fill={p.missed ? 'white' : color(p.score)} stroke={color(p.score)} strokeWidth={p.missed ? 2 : 0} />
      ))}
    </svg>
  );
}

export function TeacherDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { api, view, run, openClass } = useAdmin();
  const { data, reload } = useDetail(id ? () => api.getTeacher(id, view.range) : null, [id, view.range.from, view.range.to]);
  const t = data?.teacher;
  const act = async (u: Parameters<typeof api.updateTeacher>[1], msg: string) => {
    if (!id) return;
    if (await run(() => api.updateTeacher(id, u), msg)) await reload();
  };
  const parts: ComponentResult[] = data
    ? (Object.entries(data.parts) as [ComponentId, number | null][])
        .filter(([, v]) => v !== null)
        .map(([pid, v]) => ({ id: pid, weight: view.config.config.scoring.weights.held[pid as 'punctuality'] ?? 0, start: 5, score: v!, weighted: 0, deductions: v! < 5 ? [{ label: '', points: v! - 5 }] : [] }))
    : [];
  return (
    <Modal
      open={!!id}
      onClose={onClose}
      variant="drawer"
      size="lg"
      title={t?.name ?? 'Teacher'}
      description={data ? `${data.row.classes} class${data.row.classes === 1 ? '' : 'es'} in this period · average ${data.row.average?.toFixed(2) ?? 'N/A'}` : undefined}
    >
      {data && t ? (
        <div className="grid gap-5">
          <div className="flex flex-wrap items-center gap-2">
            {t.probation ? <Chip tone="warning">On probation</Chip> : null}
            {t.coaching ? <Chip tone="auto">Coaching</Chip> : null}
            {t.auditRate ? <Chip tone="neutral">Audit rate {Math.round(t.auditRate * 100)}%</Chip> : null}
            <Chip tone="neutral">{t.leaveDays} leave days this month</Chip>
          </div>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Actions</h3>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={t.coaching ? 'secondary' : 'primary'} onClick={() => act({ coaching: !t.coaching }, t.coaching ? 'Coaching flag removed' : `${t.name} flagged for coaching`)}>
                {t.coaching ? 'Remove coaching flag' : 'Flag for coaching'}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => act({ probation: !t.probation }, t.probation ? 'Probation ended' : `${t.name} put on probation`)}>
                {t.probation ? 'End probation' : 'Put on probation (more reviews)'}
              </Button>
              <label className="inline-flex items-center gap-2 text-sm">
                <span className="text-muted">Audit rate</span>
                <Select
                  aria-label="Audit rate for this teacher"
                  className="h-9 w-28"
                  value={t.auditRate === null ? '' : String(t.auditRate)}
                  onChange={(e) => act({ auditRate: e.target.value === '' ? null : Number(e.target.value) }, 'Audit rate updated')}
                >
                  <option value="">Default</option>
                  {[0.25, 0.5, 1].map((r) => (
                    <option key={r} value={r}>
                      {Math.round(r * 100)}%
                    </option>
                  ))}
                </Select>
              </label>
            </div>
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Score history</h3>
            <HistoryChart points={data.history} label={`${t.name}'s class scores`} bands={view.config.config.scoring.ring} />
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Part averages</h3>
            <ComponentBars components={parts} onOpen={() => undefined} />
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Recent classes</h3>
            <ul className="grid gap-1">
              {data.recent.map((r) => (
                <li key={r.classId}>
                  <button type="button" onClick={() => openClass(r.classId)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm transition hover:bg-soft">
                    <span className="w-36 shrink-0 whitespace-nowrap tabular-nums text-muted">{when(r.date)}</span>
                    <span className="min-w-0 flex-1 truncate">{r.student}</span>
                    {r.redFlag ? (
                      <Chip tone="danger" size="sm" icon="flag">
                        Red flag
                      </Chip>
                    ) : null}
                    <ScoreBadge value={r.score} provisional={r.provisional} />
                    <Icon name="chevronRight" size={14} className="text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Monitor feedback</h3>
            {data.feedback.length ? (
              <ul className="grid gap-2">
                {data.feedback.map((f) => (
                  <li key={f.classId} className="rounded-lg border border-line px-3 py-2 text-sm">
                    “{f.text}”
                    <span className="mt-0.5 block text-xs text-muted">
                      {f.monitor} · {when(f.date)} {f.rating !== null ? `· rated ${f.rating}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No written feedback yet.</p>
            )}
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Notes</h3>
            <Notes notes={t.notes} />
            <NoteForm onSave={(text) => act({ note: text }, 'Note added')} />
          </section>
        </div>
      ) : (
        <p className="text-sm text-muted">Loading…</p>
      )}
    </Modal>
  );
}

export function MonitorDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { api, view, run, openClass } = useAdmin();
  const { data, reload } = useDetail(id ? () => api.getMonitor(id, view.range) : null, [id, view.range.from, view.range.to]);
  const [to, setTo] = useState('');
  const m = data?.monitor;
  const cfg = view.config.config.monitor;
  const act = async (u: Parameters<typeof api.updateMonitor>[1], msg: string) => {
    if (!id) return;
    if (await run(() => api.updateMonitor(id, u), msg)) await reload();
  };
  const effectiveRate = m ? (m.auditRate ?? (m.overturnedBefore ? cfg.audit.overturnedBeforeRate : cfg.audit.randomRate)) : 0;
  return (
    <Modal
      open={!!id}
      onClose={onClose}
      variant="drawer"
      size="lg"
      title={m ? `Monitor ${m.name}` : 'Monitor'}
      description={data ? `${data.row.reviewsDone} reviews in this period · review quality ${data.row.average?.toFixed(2) ?? 'N/A'}` : undefined}
    >
      {data && m ? (
        <div className="grid gap-5">
          <dl className="grid grid-cols-3 gap-2 text-sm">
            {[
              ['Open reviews', data.workload.open],
              ['Late now', data.workload.overdue],
              ['Done in 7 days', data.workload.doneThisWeek],
            ].map(([l, v]) => (
              <div key={String(l)} className="rounded-xl bg-soft/60 px-3 py-2.5">
                <dt className="text-xs text-muted">{l}</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Actions</h3>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 text-sm">
                <span className="text-muted">Audit rate (now {Math.round(effectiveRate * 100)}%)</span>
                <Select
                  aria-label="Audit rate for this monitor"
                  className="h-9 w-28"
                  value={m.auditRate === null ? '' : String(m.auditRate)}
                  onChange={(e) => act({ auditRate: e.target.value === '' ? null : Number(e.target.value) }, 'Audit rate updated')}
                >
                  <option value="">Default</option>
                  {[0.25, 0.5, 1].map((r) => (
                    <option key={r} value={r}>
                      {Math.round(r * 100)}%
                    </option>
                  ))}
                </Select>
              </label>
              <span className="inline-flex items-center gap-1.5">
                <Select aria-label="Reassign queue to" className="h-9 w-36" value={to} onChange={(e) => setTo(e.target.value)}>
                  <option value="">Reassign queue to…</option>
                  {view.monitorList
                    .filter((x) => x.id !== m.id)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                </Select>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!to || !data.workload.open}
                  onClick={async () => {
                    await act({ reassignQueueTo: to }, `Queue reassigned to ${view.monitorList.find((x) => x.id === to)?.name}`);
                    setTo('');
                  }}
                >
                  Reassign {data.workload.open}
                </Button>
              </span>
            </div>
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Review quality history</h3>
            <HistoryChart points={data.history} label={`${m.name}'s review quality; hollow dots are missed reviews`} bands={cfg.ring} />
            <p className="text-xs text-muted">Hollow dots are missed reviews (scored {cfg.missedReviewScore}).</p>
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Warnings</h3>
            {data.row.warnings.length ? (
              <ul className="grid gap-1.5">
                {data.row.warnings.map((w) => (
                  <li key={w} className="flex items-start gap-2 text-sm">
                    <Icon name="alert" size={15} className="mt-0.5 shrink-0 text-warn" />
                    <span>
                      <span className="font-medium">{qualityWarningLabels[w]}</span> — {qualityWarningHints[w]}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No warnings.</p>
            )}
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Overturned decisions</h3>
            {data.overturned.length ? (
              <ul className="grid gap-1">
                {data.overturned.map((o, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => openClass(o.classId)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm transition hover:bg-soft">
                      <span className="w-36 shrink-0 whitespace-nowrap tabular-nums text-muted">{when(o.date)}</span>
                      <span className="min-w-0 flex-1">
                        {o.label}
                        {o.reason ? <span className="block text-xs text-muted">{o.reason}</span> : null}
                      </span>
                      <Icon name="chevronRight" size={14} className="text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Nothing overturned.</p>
            )}
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Notes</h3>
            <Notes notes={m.notes} />
            <NoteForm onSave={(text) => act({ note: text }, 'Note added')} />
          </section>
        </div>
      ) : (
        <p className="text-sm text-muted">Loading…</p>
      )}
    </Modal>
  );
}

