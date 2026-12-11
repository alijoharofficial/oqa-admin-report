'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { TextArea } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { tierLabel, type MonthRow } from '@/lib/admin/monthEnd';
import { useAdmin } from '../AdminContext';
import { AdminInfoTip, DataTable, Field, ScoreBadge, SectionTitle, Td, inputClass, pkr, when } from '../parts';
import { bucketChip } from './ReviewsTab';

const monthName = (m: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));

function download(filename: string, mime: string, data: string | Uint8Array) {
  const blob = new Blob([typeof data === 'string' ? data : new Uint8Array(data)], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function AdjustmentDialog({ row, month, onClose }: { row: MonthRow | null; month: string; onClose: () => void }) {
  const { api, run, flash } = useAdmin();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const n = Number(amount);
  const ok = amount.trim() !== '' && Number.isFinite(n) && n !== 0 && reason.trim().length > 0;
  return (
    <Modal
      open={!!row}
      onClose={onClose}
      size="sm"
      title="Manual adjustment"
      description={row ? `${row.name} · ${monthName(month)}` : undefined}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={async () => {
              setTried(true);
              if (!ok || !row) return;
              const r = await run(() => api.addAdjustment(month, { personId: row.personId, amountPkr: Math.round(n), reason }), 'Adjustment added');
              if (r) {
                flash(row.personId);
                setAmount('');
                setReason('');
                setTried(false);
                onClose();
              }
            }}
          >
            Add adjustment
          </Button>
        </>
      }
    >
      {row ? (
        <div className="grid gap-4">
          <Field label="Amount (PKR)" htmlFor="adj-amount" hint="Positive adds to the deduction; negative refunds part of it." required>
            <input id="adj-amount" inputMode="numeric" className={cn(inputClass, tried && !(Number.isFinite(n) && n !== 0) && 'border-danger')} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. -500" />
          </Field>
          <Field label="Reason" htmlFor="adj-reason" hint="Required. Logged with your name and the time." required>
            <TextArea id="adj-reason" label="Reason" value={reason} max={200} rows={2} invalid={tried && !reason.trim()} onChange={setReason} />
          </Field>
          {row.adjustments.length ? (
            <ul className="grid gap-1 text-xs text-muted">
              {row.adjustments.map((a, i) => (
                <li key={i}>
                  {a.amountPkr > 0 ? '+' : ''}
                  {pkr(a.amountPkr)} · {a.reason} · {a.by}, {when(a.at)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

export function MonthEndTab() {
  const { view, api, run, month, setMonth, setTab, setFilters, openClass, highlight } = useAdmin();
  const me = view.monthEnd;
  const cfg = { scoring: view.config.config.scoring, monitor: view.config.config.monitor };
  const [adjust, setAdjust] = useState<MonthRow | null>(null);
  const [confirm, setConfirm] = useState(false);
  const tiers = [...cfg.monitor.salaryDeductionTiers].sort((a, b) => b.below - a.below);
  const leave = cfg.monitor.leave;
  const locked = !!me.signedOff;
  const total = me.rows.reduce((s, r) => s + r.totalDeduction, 0);

  const exportAs = async (format: 'csv' | 'xlsx') => {
    const f = await run(() => api.exportMonth(me.month, format), `Exported ${format.toUpperCase()}`);
    if (f) download(f.filename, f.mime, f.data);
  };

  const table = (role: 'teacher' | 'monitor') => {
    const rows = me.rows.filter((r) => r.role === role);
    return (
      <DataTable
        label={role === 'teacher' ? 'Teachers' : 'Monitors'}
        head={[role === 'teacher' ? 'Teacher' : 'Monitor', role === 'teacher' ? 'Classes' : 'Reviews', 'Monthly average', 'Salary tier', 'Leave days', 'Leave deduction', 'Adjustments', 'Total deduction', role === 'teacher' ? 'Students to reassign' : '', 'Status']}
      >
        {rows.map((r) => (
          <tr key={r.personId} className={cn('border-b border-line last:border-0', highlight.has(r.personId) && 'row-pulse')}>
            <Td className="font-medium">{r.name}</Td>
            <Td className="tabular-nums">{r.classes}</Td>
            <Td>
              <ScoreBadge value={r.average} bands={role === 'monitor' ? cfg.monitor.ring : { green: 4, amber: 3.5 }} />
            </Td>
            <Td className="whitespace-nowrap">
              <span className="block text-xs text-muted">{tierLabel(r.average, cfg)}</span>
              <span className={cn('tabular-nums', r.tierDeduction && 'text-danger')}>{r.tierDeduction ? `−${pkr(r.tierDeduction)}` : 'None'}</span>
            </Td>
            <Td className="tabular-nums">{r.leaveDays}</Td>
            <Td className={cn('whitespace-nowrap tabular-nums', r.leaveDeduction && 'text-danger')}>{r.leaveDeduction ? `−${pkr(r.leaveDeduction)}` : '—'}</Td>
            <Td className="whitespace-nowrap">
              {r.adjustmentTotal ? <span className="tabular-nums">{r.adjustmentTotal > 0 ? `−${pkr(r.adjustmentTotal)}` : `+${pkr(-r.adjustmentTotal)}`}</span> : null}
              {!locked ? (
                <Button size="sm" variant="ghost" onClick={() => setAdjust(r)} aria-label={`Add adjustment for ${r.name}`}>
                  <Icon name="plus" size={14} />
                </Button>
              ) : null}
            </Td>
            <Td className={cn('whitespace-nowrap font-semibold tabular-nums', r.totalDeduction && 'text-danger')}>{r.totalDeduction ? `−${pkr(r.totalDeduction)}` : '0'}</Td>
            <Td className="text-xs">
              {role === 'teacher' ? (
                r.studentsToReassign.length ? (
                  <Chip tone="danger" size="sm">
                    {r.studentsToReassign.length} student{r.studentsToReassign.length === 1 ? '' : 's'}
                  </Chip>
                ) : (
                  '—'
                )
              ) : null}
            </Td>
            <Td>
              {locked ? (
                <Chip tone="success" size="sm" icon="lock">
                  Locked
                </Chip>
              ) : r.open ? (
                <Chip tone="warning" size="sm">
                  {r.open} open
                </Chip>
              ) : (
                <Chip tone="success" size="sm">
                  Ready
                </Chip>
              )}
            </Td>
          </tr>
        ))}
      </DataTable>
    );
  };

  return (
    <section aria-labelledby="me-title" className="grid gap-5">
      <SectionTitle
        title={<span id="me-title">Month-end · {monthName(me.month)}</span>}
        info={<AdminInfoTip id="monthEnd" label="Month-end" />}
        meta={
          <>
            <label className="sr-only" htmlFor="me-month">
              Month
            </label>
            <select id="me-month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 rounded-[10px] border border-line-strong bg-card px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25">
              {me.months.map((m) => (
                <option key={m} value={m}>
                  {monthName(m)}
                </option>
              ))}
            </select>
            <Button size="sm" variant="secondary" onClick={() => exportAs('csv')}>
              <Icon name="download" size={15} /> CSV
            </Button>
            <Button size="sm" variant="secondary" onClick={() => exportAs('xlsx')}>
              <Icon name="download" size={15} /> XLSX
            </Button>
            {!locked ? (
              <Button
                size="sm"
                variant="primary"
                aria-disabled={!me.canSignOff.ok || undefined}
                className={cn(!me.canSignOff.ok && 'cursor-not-allowed opacity-50')}
                onClick={() => (me.canSignOff.ok ? setConfirm(true) : undefined)}
                title={me.canSignOff.reason}
              >
                <Icon name="lock" size={15} /> Sign off month
              </Button>
            ) : null}
          </>
        }
      />

      {locked ? (
        <div role="status" className="flex items-center gap-3 rounded-card border border-success/20 bg-success-soft px-4 py-3 text-sm text-success">
          <Icon name="lock" size={18} />
          <span>
            <strong>Signed off</strong> by {me.signedOff!.by} on {when(me.signedOff!.at)}. The month is locked; exports are ready for payroll.
          </span>
        </div>
      ) : me.blockers.length ? (
        <div role="alert" className="rounded-card border border-danger/25 bg-danger-soft px-4 py-3.5">
          <p className="flex items-center gap-2 text-sm font-semibold text-danger">
            <Icon name="alert" size={18} /> {me.blockers.length} class{me.blockers.length === 1 ? '' : 'es'} still {me.blockers.length === 1 ? 'has' : 'have'} open reviews — payroll can&apos;t be signed off.
          </p>
          <ul className="mt-2 grid gap-1">
            {me.blockers.map((b) => (
              <li key={b.classId} className="flex flex-wrap items-center gap-2 text-sm">
                <Chip tone={bucketChip[b.bucket].tone} size="sm">
                  {bucketChip[b.bucket].label}
                </Chip>
                <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => openClass(b.classId)}>
                  {b.teacher} → {b.student} · {when(b.classEnd)}
                </button>
                <span className="text-muted">with {b.monitor}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto"
                  onClick={() => {
                    setFilters({ reviews: 'all' });
                    setTab('reviews');
                  }}
                >
                  Go to Reviews <Icon name="chevronRight" size={14} />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div role="status" className="flex items-center gap-2 rounded-card border border-success/20 bg-success-soft px-4 py-3 text-sm text-success">
          <Icon name="checkCircle" size={18} /> Every class has a final review. Ready to sign off · total deductions {pkr(total)}.
        </div>
      )}

      <details className="rounded-card border border-line bg-card px-4 py-3 text-sm shadow-card">
        <summary className="cursor-pointer font-medium">Deduction rules</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <table className="text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="pb-1 font-medium">Average score</th>
                <th className="pb-1 font-medium">Deduction from total salary</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              <tr>
                <td className="py-0.5">{tiers[0]!.below.toFixed(2)} or above</td>
                <td>None</td>
              </tr>
              {tiers.map((t) => (
                <tr key={t.below}>
                  <td className="py-0.5">Below {t.below}</td>
                  <td>−{pkr(t.deductionPkr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="grid gap-1 text-sm">
            <li>
              Leave: {leave.freeDays + 1}–{leave.reassignAfterDays} days → −{pkr(leave.perDayPkr)} per day beyond {leave.freeDays}.
            </li>
            <li>More than {leave.reassignAfterDays} days → students are reassigned.</li>
            <li>Missed monitor reviews count as {cfg.monitor.missedReviewScore} in the monitor&apos;s average.</li>
            <li>Only one tier deduction per person per month. Manual adjustments need a reason and are logged.</li>
          </ul>
        </div>
      </details>

      <div className="grid gap-2">
        <h3 className="text-sm font-semibold">Teachers</h3>
        {table('teacher')}
      </div>
      <div className="grid gap-2">
        <h3 className="text-sm font-semibold">Monitors</h3>
        {table('monitor')}
      </div>

      <AdjustmentDialog row={adjust} month={me.month} onClose={() => setAdjust(null)} />
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        size="sm"
        title={`Sign off ${monthName(me.month)}?`}
        description="This locks the month. Scores, deductions and adjustments can't change after this."
        footer={
          <>
            <Button onClick={() => setConfirm(false)}>Cancel</Button>
            <Button
              variant="primary"
              data-autofocus
              onClick={async () => {
                const r = await run(() => api.signOff(me.month), 'Month signed off — exporting for payroll');
                setConfirm(false);
                if (r) await exportAs('xlsx');
              }}
            >
              <Icon name="lock" size={16} /> Sign off and export
            </Button>
          </>
        }
      >
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-xl bg-soft/60 px-3 py-2.5">
            <dt className="text-xs text-muted">People</dt>
            <dd className="text-lg font-semibold tabular-nums">{me.rows.length}</dd>
          </div>
          <div className="rounded-xl bg-soft/60 px-3 py-2.5">
            <dt className="text-xs text-muted">Total deductions</dt>
            <dd className="text-lg font-semibold tabular-nums">{pkr(total)}</dd>
          </div>
        </dl>
      </Modal>
    </section>
  );
}
