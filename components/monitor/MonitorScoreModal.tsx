'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { TabList } from '@/components/ui/Tabs';
import {
  monitorConfig as c,
  qualityWarningHints,
  qualityWarningLabels,
  reviewComponentHints,
  reviewComponentLabels,
  type QualityWarningId,
} from '@/lib/monitor';
import { formatPkr, signed } from '@/lib/report/time';
import { useReview } from './ReviewContext';

type Tab = 'review' | 'rules' | 'salary';

function Receipt() {
  const { reviewScore, readOnly } = useReview();
  return (
    <div className="grid gap-3">
      {reviewScore.components.map((comp) => (
        <div key={comp.id} className="rounded-xl border border-line p-4">
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-medium text-ink">{reviewComponentLabels[comp.id]}</p>
            <p className="text-xs text-muted">Counts for {Math.round(comp.weight * 100)}%</p>
          </div>
          <p className="text-xs text-muted">{reviewComponentHints[comp.id]}</p>
          <dl className="mt-3 grid gap-1.5 text-sm tabular-nums">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Start</dt>
              <dd>{comp.start.toFixed(1)}</dd>
            </div>
            {comp.deductions.length === 0 ? (
              <div className="flex justify-between gap-3 text-success">
                <dt>
                  {comp.pending ? (
                    <Chip tone="locked" size="sm" icon="hourglass">
                      Pending audit
                    </Chip>
                  ) : (
                    (comp.note ?? 'No deductions')
                  )}
                </dt>
                <dd>0</dd>
              </div>
            ) : (
              comp.deductions.map((d, i) => (
                <div key={i} className="flex justify-between gap-3">
                  <dt className="min-w-0">{d.label}</dt>
                  <dd className="shrink-0 font-medium text-danger">{signed(d.points)}</dd>
                </div>
              ))
            )}
            <div className="mt-1 flex justify-between gap-3 border-t border-line pt-2 font-medium">
              <dt>
                Score {comp.score.toFixed(2)} × {Math.round(comp.weight * 100)}%
              </dt>
              <dd>{comp.weighted.toFixed(2)}</dd>
            </div>
          </dl>
        </div>
      ))}
      <div className="rounded-xl bg-ink p-4 text-white">
        <p className="text-sm text-white/75">Review quality</p>
        <p className="mt-1 text-sm tabular-nums">
          {reviewScore.components.map((x) => x.weighted.toFixed(2)).join(' + ')} ={' '}
          <span className="font-serif text-2xl font-semibold">{reviewScore.total.toFixed(2)}</span>
        </p>
        <p className="mt-1 text-xs text-white/75">
          {readOnly ? 'As submitted.' : 'Provisional: what you would get if you submitted now.'} Accuracy is final after admin&apos;s audit.
        </p>
      </div>
    </div>
  );
}

function Table({ head, rows }: { head: [string, string]; rows: [ReactNode, ReactNode][] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-muted">
          <th className="py-1.5 font-medium">{head[0]}</th>
          <th className="py-1.5 text-right font-medium">{head[1]}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map(([a, b], i) => (
          <tr key={i}>
            <td className="py-1.5 pr-3">{a}</td>
            <td className="py-1.5 text-right font-medium tabular-nums">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Rules() {
  const t = c.timeliness;
  const w = c.weights;
  const box = (id: keyof typeof w, rows: [ReactNode, ReactNode][], head: [string, string] = ['What happened', 'Score']) => (
    <div className="rounded-xl border border-line p-4">
      <p className="font-medium">
        {reviewComponentLabels[id]} <span className="text-xs font-normal text-muted">· {Math.round(w[id] * 100)}%</span>
      </p>
      <p className="mb-2 text-xs text-muted">{reviewComponentHints[id]}. Starts at 5, never below 1.</p>
      <Table head={head} rows={rows} />
    </div>
  );
  return (
    <div className="grid gap-3">
      {box('timeliness', [
        ...t.bands.map((b, i): [string, string] => [
          i === 0 ? `Submitted within ${b.maxHours} hrs of class end` : `${t.bands[i - 1]!.maxHours} to ${b.maxHours} hrs`,
          String(b.score),
        ]),
        [`Over ${t.bands[t.bands.length - 1]!.maxHours} hrs`, String(t.lateScore)],
        [`Any red flag decided after ${t.redFlagDecideWithinHours} hr`, signed(-t.redFlagLatePenalty)],
      ])}
      {box(
        'accuracy',
        [
          ['Until admin checks (a random sample of reviews)', `${c.componentMax} — "Pending audit"`],
          ['Admin agrees', String(c.componentMax)],
          ['Each overturned decision (teacher change, dispute, negative sign)', signed(-c.accuracy.overturnedPenalty)],
          [
            `Each rating ${c.accuracy.ratingDiffThreshold}+ points from admin's (a ${c.accuracy.ratingDiffThreshold - 1}-point difference doesn't count)`,
            signed(-c.accuracy.ratingDiffPenalty),
          ],
          ['Red flag wrongly rejected or missed', `Accuracy = ${c.accuracy.redFlagErrorScore}`],
        ],
        ['What happened', 'Effect'],
      )}
      {box('live', [
        ...c.live.bands.map((b, i): [string, string] => [
          i === 0 ? `Joined within ${b.maxMinutes} min of a live alert` : `${c.live.bands[i - 1]!.maxMinutes} to ${b.maxMinutes} min`,
          String(b.score),
        ]),
        [`Later than ${c.live.bands[c.live.bands.length - 1]!.maxMinutes} min, or not joined`, String(c.live.lateScore)],
        ['No live alert in the class', String(c.live.noAlertScore)],
        ['You were already in the class when the alert came', String(c.live.alreadyInClassScore)],
        ['More than one alert', 'Average of each alert'],
      ])}
      <p className="rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm text-accent">
        Live alerts: the teacher hasn&apos;t joined {c.liveAlertTriggers.teacherNotJoinedMin} min after the start, a silence of{' '}
        {c.liveAlertTriggers.silenceMin}+ min, or a red flag in chat. Your ratings of the
        teacher only change the teacher&apos;s class score — never your review quality. Unfinished items block Submit and show as a
        to-do list; they never lower your score.
      </p>
      <div className="rounded-xl bg-soft p-4 text-sm">
        <p className="font-medium">Quality warnings</p>
        <p className="mt-0.5 text-xs text-muted">Shown as amber chips and logged for admin. They don&apos;t change this review&apos;s score.</p>
        <ul className="mt-1.5 grid gap-1">
          {(Object.keys(qualityWarningLabels) as QualityWarningId[]).map((id) => (
            <li key={id} className="flex items-start gap-2">
              <Icon name="alert" size={14} className="mt-0.5 shrink-0 text-warn" />
              <span>
                <span className="font-medium">{qualityWarningLabels[id]}:</span> {qualityWarningHints[id].toLowerCase()}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl bg-soft p-4 text-sm">
        <p className="font-medium">Missed reviews</p>
        <p className="mt-0.5">A class not reviewed within {c.missedReviewHours} hrs is scored {c.missedReviewScore}.</p>
      </div>
    </div>
  );
}

function Salary() {
  const pos = (v: number) => `${((v - 1) / 4) * 100}%`;
  const tiers = c.salaryDeductionTiers;
  const zones = [
    { from: 1, to: 2.5, cls: 'bg-danger' },
    { from: 2.5, to: 3, cls: 'bg-danger/80' },
    { from: 3, to: 3.5, cls: 'bg-danger/55' },
    { from: 3.5, to: 4, cls: 'bg-warn' },
    { from: 4, to: 5, cls: 'bg-success' },
  ];
  const l = c.leave;
  return (
    <div className="grid gap-4">
      <div className="rounded-xl border border-line p-4">
        <p className="font-medium">Salary deduction</p>
        <p className="text-sm text-muted">
          Your review scores for the month are averaged at month end. Based on that average, one deduction is made.
        </p>
        <div className="mt-3">
          <Table
            head={['Average review score', 'What happens']}
            rows={[
              [`${tiers[tiers.length - 1]!.below.toFixed(2)} or above`, <span key="ok" className="text-success">No deduction</span>],
              ...[...tiers].reverse().map((t): [string, string] => [`Below ${t.below}`, `−${formatPkr(t.deductionPkr)}`]),
            ]}
          />
        </div>
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-warn-bg px-3.5 py-2.5 text-sm font-medium text-warn-ink">
          <Icon name="wallet" size={16} className="mt-0.5 shrink-0" />
          This amount will be deducted from your total salary.
        </p>
        <p className="mt-2 text-xs text-muted">Only one deduction applies — the one for your score range. Missed reviews count as a score of 1.</p>

        <div className="relative mt-5 pb-7" aria-hidden>
          <div className="flex h-3 overflow-hidden rounded-full">
            {zones.map((z) => (
              <span key={z.from} className={z.cls} style={{ width: `${((z.to - z.from) / 4) * 100}%` }} />
            ))}
          </div>
          {[1, 2.5, 3, 3.5, 4, 5].map((v) => (
            <span key={v} className="absolute top-5 -translate-x-1/2 text-[11px] tabular-nums text-muted" style={{ left: pos(v) }}>
              {v}
            </span>
          ))}
        </div>
        <p className="sr-only">Scale from 1 to 5 with ticks at 2.5, 3, 3.5 and 4.</p>
      </div>

      <div className="rounded-xl border border-line p-4">
        <p className="mb-2 font-medium">Leave days</p>
        <Table
          head={['Leave days this month', 'What happens']}
          rows={[
            [`Up to ${l.freeDays}`, 'Nothing'],
            [`${l.freeDays + 1} to ${l.reassignAfterDays}`, `−${formatPkr(l.perDayPkr)} per day beyond ${l.freeDays}`],
            [`More than ${l.reassignAfterDays}`, 'Your classes are reassigned'],
          ]}
        />
      </div>
    </div>
  );
}

export function MonitorScoreModal({ open, onClose, initialTab = 'review' }: { open: boolean; onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);
  return (
    <Modal open={open} onClose={onClose} size="lg" title="How your score works" description="You are scored on how well you review, not on the teacher.">
      <div className="-mt-1 mb-4">
        <TabList<Tab>
          label="Review score help"
          idPrefix="mscore"
          variant="pill"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'review', label: 'This review score' },
            { id: 'rules', label: 'The rules' },
            { id: 'salary', label: 'Salary deduction' },
          ]}
        />
      </div>
      <div role="tabpanel" id={`mscore-panel-${tab}`} aria-labelledby={`mscore-tab-${tab}`}>
        {tab === 'review' ? <Receipt /> : tab === 'rules' ? <Rules /> : <Salary />}
      </div>
    </Modal>
  );
}
