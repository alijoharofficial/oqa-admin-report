'use client';

import { Modal } from '@/components/ui/Modal';
import { useAdmin } from '../AdminContext';

/** "Admin guide": what to do each day, in plain words. Numbers come from the active config. */
export function GuideDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { view } = useAdmin();
  const m = view.config.config.monitor;
  const steps: [string, string][] = [
    ['1. Start on Today', 'Work down “Needs your action” from the top. It is already in priority order: red flags, late reviews, urgent concerns, parent complaints, then audits.'],
    ['2. Red flags — same day', `Play the moment, read the excerpt, pick the action and write a note. Contact the parent if needed. You can overturn a monitor's rejection: that sets the class score to ${m.redFlagConfirmedClassScore} and the monitor's Accuracy to ${m.accuracy.redFlagErrorScore}.`],
    ['3. Late reviews', `Overdue after ${m.timeliness.reviewWithinHours} hrs, escalated after ${m.escalateAfterHours} hrs, missed after ${m.missedReviewHours} hrs (counts as ${m.missedReviewScore} for the monitor). Reassign, or review it yourself with the same form monitors use.`],
    ['4. Audits', `Agree or overturn each decision and give your own ratings. Each overturn costs the monitor ${m.accuracy.overturnedPenalty} Accuracy; each rating ${m.accuracy.ratingDiffThreshold}+ points off costs ${m.accuracy.ratingDiffPenalty}. Overturns also correct the teacher's class score.`],
    ['5. Concerns & complaints', 'Open the class report and recording, set the status, write a response and log any parent contact.'],
    ['6. Month-end', 'Clear every open review first (the banner lists them). Add manual adjustments with a reason, then sign off. This locks the month and exports the payroll file.'],
    ['Anywhere', 'Click any row to open its details. The class report shows everything about one class, including the full audit trail. Search finds teachers, students, monitors and class IDs.'],
  ];
  return (
    <Modal open={open} onClose={onClose} variant="drawer" title="Admin guide" description="What to do, in order.">
      <ol className="grid gap-4">
        {steps.map(([t, d]) => (
          <li key={t}>
            <p className="font-semibold">{t}</p>
            <p className="mt-0.5 text-sm text-muted">{d}</p>
          </li>
        ))}
      </ol>
    </Modal>
  );
}
