'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { TabList } from '@/components/ui/Tabs';
import { Toggle } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { signalLabels } from '@/lib/report/labels';
import type { SignalId } from '@/lib/report/types';
import { getPath, setPath, validateConfig, weightGroups, weightTotalPct, type AppConfig } from '@/lib/admin/configVersions';
import { useAdmin } from '../AdminContext';
import { AdminInfoTip, inputClass, when } from '../parts';

type Kind = 'num' | 'pct' | 'bool';
interface Def {
  path: string;
  label: string;
  kind?: Kind;
  suffix?: string;
}

const sections: { title: string; fields: Def[] }[] = [
  {
    title: 'Thresholds',
    fields: [
      { path: 'scoring.punctuality.earlyFullMin', label: 'Join early for full punctuality', suffix: 'min' },
      { path: 'scoring.punctuality.absentAfterLateMin', label: 'Later than this = teacher absent', suffix: 'min' },
      { path: 'scoring.teaching.speakingLowPct', label: 'Low speaking time below', suffix: '%' },
      { path: 'scoring.teaching.silenceMin', label: 'Silence counts after', suffix: 'min' },
      { path: 'scoring.conduct.noiseHighMin', label: 'High background noise after', suffix: 'min' },
      { path: 'scoring.ring.green', label: 'Class score green from' },
      { path: 'scoring.ring.amber', label: 'Class score amber from' },
      { path: 'monitor.accuracy.ratingDiffThreshold', label: 'Rating counts as off when this far from admin’s', suffix: 'points' },
      { path: 'monitor.accuracy.overturnedPenalty', label: 'Accuracy lost per overturned decision' },
      { path: 'monitor.redFlagConfirmedClassScore', label: 'Class score after a confirmed red flag' },
      { path: 'scoring.includeMonitorQualityInClassScore', label: 'Include monitor’s teaching quality in the class score', kind: 'bool' },
    ],
  },
  {
    title: 'Deadlines',
    fields: [
      { path: 'scoring.report.deadlineHours', label: 'Teacher report due after class', suffix: 'hrs' },
      { path: 'scoring.noShow.waitMin', label: 'Teacher waits for a no-show student', suffix: 'min' },
      { path: 'monitor.timeliness.reviewWithinHours', label: 'Review overdue after', suffix: 'hrs' },
      { path: 'monitor.escalateAfterHours', label: 'Review escalated after', suffix: 'hrs' },
      { path: 'monitor.missedReviewHours', label: 'Review missed (scores 1) after', suffix: 'hrs' },
      { path: 'monitor.timeliness.redFlagDecideWithinHours', label: 'Red flag decided within', suffix: 'hrs' },
    ],
  },
  {
    title: 'Alert rules',
    fields: [
      { path: 'monitor.liveAlertTriggers.teacherNotJoinedMin', label: 'Alert: teacher not joined after', suffix: 'min' },
      { path: 'monitor.liveAlertTriggers.silenceMin', label: 'Alert: silence longer than', suffix: 'min' },
    ],
  },
  {
    title: 'Audit rates',
    fields: [
      { path: 'monitor.audit.randomRate', label: 'Random sample', kind: 'pct' },
      { path: 'monitor.audit.overturnedBeforeRate', label: 'Monitors overturned before', kind: 'pct' },
      { path: 'monitor.audit.allConfirmedRedFlags', label: 'Audit every confirmed red flag', kind: 'bool' },
    ],
  },
  {
    title: 'Leave rules',
    fields: [
      { path: 'monitor.leave.freeDays', label: 'Free leave days', suffix: 'days' },
      { path: 'monitor.leave.perDayPkr', label: 'Deduction per extra day', suffix: 'PKR' },
      { path: 'monitor.leave.reassignAfterDays', label: 'Reassign students after', suffix: 'days' },
    ],
  },
];

function NumberField({ def, value, onChange }: { def: Def; value: number; onChange: (v: number) => void }) {
  const pct = def.kind === 'pct';
  const shown = pct ? Math.round(value * 1000) / 10 : value;
  const id = `cfg-${def.path}`;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-3">
      <label htmlFor={id} className="text-sm">
        {def.label}
      </label>
      <span className="relative">
        <input
          id={id}
          type="number"
          step="any"
          className={cn(inputClass, 'h-9 pr-12 text-right tabular-nums')}
          value={Number.isFinite(shown) ? shown : ''}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (e.target.value !== '' && Number.isFinite(n)) onChange(pct ? n / 100 : n);
          }}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">{pct ? '%' : def.suffix}</span>
      </span>
    </div>
  );
}

type SettingsTab = 'rules' | 'texts' | 'lists' | 'history';

export function SettingsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { view, api, run } = useAdmin();
  const [draft, setDraft] = useState<AppConfig>(view.config.config);
  const [tab, setTab] = useState<SettingsTab>('rules');
  const [effectiveFrom, setEffectiveFrom] = useState(view.range.to);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!open) return;
    setDraft(structuredClone(view.config.config));
    setEffectiveFrom(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date(view.now)));
    setNote('');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const errors = useMemo(() => validateConfig(draft), [draft]);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(view.config.config), [draft, view.config.config]);
  const set = (path: string, v: unknown) => setDraft((d) => setPath(d, path, v));

  const save = async () => {
    if (errors.length || !dirty) return;
    // Teachers and monitors share the leave rules.
    const cfg = setPath(draft, 'scoring.monthly.leave', draft.monitor.leave);
    const r = await run(() => api.saveConfig(cfg, { effectiveFrom, note: note.trim() || 'Rules updated' }), (x) => `Saved as version ${x.item.version}`);
    if (r) onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="drawer"
      size="lg"
      title="Settings"
      description={`Editing version ${view.config.version} (in force since ${view.config.effectiveFrom}).`}
      headerExtra={<AdminInfoTip id="settings" label="Settings" align="end" />}
      footer={
        <div className="grid w-full gap-2">
          {errors.length ? (
            <ul role="alert" className="grid gap-0.5 text-xs text-danger">
              {errors.map((e) => (
                <li key={e.path} className="flex items-center gap-1">
                  <Icon name="alert" size={12} /> {e.message}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-xs font-medium">
              Effective from
              <input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} className={cn(inputClass, 'h-9 w-auto')} />
            </label>
            <label className="grid min-w-40 flex-1 gap-1 text-xs font-medium">
              What changed
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Raised the audit rate" className={cn(inputClass, 'h-9')} />
            </label>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={save} disabled={!!errors.length || !dirty}>
              Save new version
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-5">
        <TabList<SettingsTab>
          label="Settings sections"
          idPrefix="settings"
          variant="pill"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'rules', label: 'Rules' },
            { id: 'texts', label: 'Help texts' },
            { id: 'lists', label: 'Lists' },
            { id: 'history', label: 'Versions', badge: <span className="text-xs text-muted">{view.configs.length}</span> },
          ]}
        />
        <div role="tabpanel" id={`settings-panel-${tab}`} aria-labelledby={`settings-tab-${tab}`} className="grid gap-6">
          {tab === 'rules' ? (
            <>
              <section className="grid gap-3">
                <h3 className="text-sm font-semibold">Weights</h3>
                {weightGroups(draft).map((g) => {
                  const total = weightTotalPct(g.weights);
                  return (
                    <fieldset key={g.id} className={cn('grid gap-2 rounded-xl border p-3', total === 100 ? 'border-line' : 'border-danger/50 bg-danger-soft/30')}>
                      <legend className="flex items-center gap-2 px-1 text-sm font-medium">
                        {g.label}
                        <Chip tone={total === 100 ? 'success' : 'danger'} size="sm">
                          {total}%
                        </Chip>
                      </legend>
                      {Object.keys(g.weights).map((k) => (
                        <NumberField key={k} def={{ path: `${g.id}.${k}`, label: k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), kind: 'pct' }} value={g.weights[k]!} onChange={(v) => set(`${g.id}.${k}`, v)} />
                      ))}
                    </fieldset>
                  );
                })}
              </section>
              {sections.map((s) => (
                <section key={s.title} className="grid gap-2.5">
                  <h3 className="text-sm font-semibold">{s.title}</h3>
                  {s.fields.map((f) =>
                    f.kind === 'bool' ? (
                      <div key={f.path} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                        <span className="text-sm">{f.label}</span>
                        <Toggle label={f.label} checked={!!getPath(draft, f.path)} onChange={(v) => set(f.path, v)} />
                      </div>
                    ) : (
                      <NumberField key={f.path} def={f} value={getPath(draft, f.path) as number} onChange={(v) => set(f.path, v)} />
                    ),
                  )}
                </section>
              ))}
              <section className="grid gap-2.5">
                <h3 className="text-sm font-semibold">Salary tiers (monthly average)</h3>
                {draft.monitor.salaryDeductionTiers.map((t, i) => (
                  <div key={i} className="grid grid-cols-2 gap-3">
                    <NumberField def={{ path: `monitor.salaryDeductionTiers.${i}.below`, label: 'Below' }} value={t.below} onChange={(v) => set(`monitor.salaryDeductionTiers.${i}.below`, v)} />
                    <NumberField def={{ path: `monitor.salaryDeductionTiers.${i}.deductionPkr`, label: 'Deduct', suffix: 'PKR' }} value={t.deductionPkr} onChange={(v) => set(`monitor.salaryDeductionTiers.${i}.deductionPkr`, v)} />
                  </div>
                ))}
              </section>
            </>
          ) : null}

          {tab === 'texts' ? (
            <>
              {(
                [
                  ['adminHelpTexts', 'Admin page'],
                  ['monitorHelpTexts', 'Monitor page'],
                  ['helpTexts', 'Teacher page'],
                ] as const
              ).map(([key, label]) => (
                <details key={key} className="rounded-xl border border-line px-3 py-2" open={key === 'adminHelpTexts'}>
                  <summary className="cursor-pointer text-sm font-semibold">
                    {label} <span className="font-normal text-muted">({Object.keys(draft[key]).length})</span>
                  </summary>
                  <div className="mt-3 grid gap-3">
                    {Object.entries(draft[key] as Record<string, string>).map(([k, v]) => (
                      <label key={k} className="grid gap-1 text-xs font-medium">
                        <span className="font-mono text-muted">{k}</span>
                        <textarea
                          value={v}
                          rows={Math.min(5, Math.max(2, Math.ceil(v.length / 70)))}
                          onChange={(e) => set(`${key}.${k}`, e.target.value)}
                          className="w-full resize-y rounded-[10px] border border-line-strong bg-card px-3 py-2 text-sm font-normal text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                        />
                      </label>
                    ))}
                  </div>
                </details>
              ))}
            </>
          ) : null}

          {tab === 'lists' ? (
            <>
              <section className="grid gap-2.5">
                <h3 className="text-sm font-semibold">Dispute reasons (teacher) — one per line</h3>
                {(Object.entries(draft.disputeReasons) as [SignalId, readonly string[]][])
                  .filter(([, v]) => v.length)
                  .map(([id, v]) => (
                    <label key={id} className="grid gap-1 text-xs font-medium">
                      {signalLabels[id]}
                      <textarea
                        value={v.join('\n')}
                        rows={3}
                        onChange={(e) => set(`disputeReasons.${id}`, e.target.value.split('\n'))}
                        className="w-full resize-y rounded-[10px] border border-line-strong bg-card px-3 py-2 text-sm font-normal"
                      />
                    </label>
                  ))}
              </section>
              <section className="grid gap-2.5">
                <h3 className="text-sm font-semibold">Reject reasons (monitor and audit)</h3>
                {Object.entries(draft.rejectReasons).map(([k, v]) => (
                  <input key={k} aria-label={`Reject reason ${k}`} value={v} onChange={(e) => set(`rejectReasons.${k}`, e.target.value)} className={cn(inputClass, 'h-9')} />
                ))}
              </section>
              <section className="grid gap-2.5">
                <h3 className="text-sm font-semibold">Negative signs</h3>
                {Object.entries(draft.negativeSigns).map(([k, v]) => (
                  <input key={k} aria-label={`Negative sign ${k}`} value={v} onChange={(e) => set(`negativeSigns.${k}`, e.target.value)} className={cn(inputClass, 'h-9')} />
                ))}
              </section>
            </>
          ) : null}

          {tab === 'history' ? (
            <ol className="grid gap-2">
              {[...view.configs].reverse().map((v) => (
                <li key={v.version} className={cn('rounded-xl border px-3 py-2.5 text-sm', v.version === view.config.version ? 'border-accent bg-accent-soft/40' : 'border-line')}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">Version {v.version}</span>
                    {v.version === view.config.version ? <Chip tone="auto" size="sm">In force</Chip> : v.effectiveFrom > view.config.effectiveFrom ? <Chip tone="neutral" size="sm">Scheduled</Chip> : null}
                  </div>
                  <p className="text-muted">
                    Effective {v.effectiveFrom} · saved by {v.createdBy}, {when(v.createdAt)}
                  </p>
                  <p>{v.note}</p>
                </li>
              ))}
              <p className="text-xs text-muted">Each class keeps the version it was scored with; it shows in the class report.</p>
            </ol>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
