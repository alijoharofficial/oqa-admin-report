# Decisions and assumptions (admin portal)

## Reuse
- This repository was empty. The monitor repo (`OQA-Monitor-Report`) already contains the teacher's tokens, UI kit and scoring engine plus the monitor engine and components, so it was copied in as the base. The monitor page's own route and shell (`MonitorReviewPage`, queue drawers) were dropped; its components are reused as they are inside admin drawers and modals by wrapping a class in the monitor's `ReviewProvider` (read-only with the monitor's submitted review). That gives the admin the same player, timeline, evidence tabs and review form with no copies.
- Small additive changes to shared code:
  - `Modal`: `size="full"` (full-screen) and wider drawers (`lg`, `xl`); only the topmost dialog reacts to Escape/Tab, so drawers and modals can stack (a class report over a red-flag drawer).
  - `Icon`: `settings`, `search`, `download`, `swap`.
  - `ScoringConfig` / `MonitorConfig` types are widened from the `as const` literals (`Widen<…>`) so an admin-edited copy type-checks. Values are unchanged.
  - `monitorConfig` gains `escalateAfterHours: 12` and `audit: { randomRate: 0.1, overturnedBeforeRate: 0.25, allConfirmedRedFlags: true }`.
  - `RedFlagKind` gains `harassment`, `harsh_language`, `outside_invitation` (the brief's red-flag types).
  - New `lib/report/helpTexts.ts` so the teacher page's help texts can be edited in Settings (the teacher repo kept them inline).

## Scores
- Class score = the monitor-reviewed score from `calculateReviewedScore` (or the teacher's provisional score before the review), with admin overrides and the audit's corrections applied. A confirmed red flag (monitor's or admin's) makes it `monitorConfig.redFlagConfirmedClassScore` (1); the receipt still shows the engine's own score next to it.
- Audit: each overturned decision −2 Accuracy, each rating 2+ points from admin's −2, a red flag the monitor rejected that admin confirms (or one admin found missing) → Accuracy 1. A confirmed red flag that admin rejects counts as an overturned decision (−2). The audit's corrected decisions and admin's ratings replace the monitor's in the class score.
- Overturning a lesson-change approval often doesn't move the class score: per the monitor rules, a rejected change falls back to the system value, which usually matches the book record (curriculum 5). The `audit-overturn` scenario therefore overturns an accepted dispute, which puts the deduction back.
- Classes reviewed by admin ("Review myself") are final but are not counted in any monitor's review quality.

## Reviews
- Overdue after `reviewWithinHours` (4), escalated after `escalateAfterHours` (12), missed after `missedReviewHours` (24), measured from class end or the last reassignment, whichever is later. Reassigning gives the new monitor a fresh window and moves the item off the late lists.
- The monitor a review was taken from counts it as missed (score 1) once 24 hrs have passed since class end; the current monitor counts it as missed if they still haven't reviewed it 24 hrs after getting it.

## Month-end
- One tier table for teachers and monitors: `monitorConfig.salaryDeductionTiers` (the brief's table: below 4 → 500 … below 2.5 → 2,000 PKR). The teacher page's older `scoringConfig.monthly.tiers` (which can remove a student) is not used here; Settings edits the shared table.
- Averages are rounded to 2 decimals before the tier is picked. Teacher averages use the teacher engine's `monthlyAverage` (no-show classes at half weight).
- Leave: every day beyond 2 costs 500 PKR; more than 5 days also lists the teacher's students for reassignment (the deduction still applies).
- Adjustments are PKR added to the deduction (negative = refund), need a reason and are logged. The total never goes below 0.
- Blockers are classes in the month without a submitted review. Sign-off locks the month (no more adjustments) and downloads the XLSX. The export is a dependency-free XLSX writer (`lib/admin/xlsx.ts`).
- Month-end defaults to last month; the mock data always covers all of last month.

## Settings
- Saving validates (weight groups total 100%, rates 0–100%, tiers ascending, deadlines overdue < escalated < missed) and appends a version with an effective date. Each class stores the version it was scored with and keeps it; admin-wide rules (deadlines, audit rates, tiers, help texts) follow the version in force today.
- Teachers and monitors share the leave rules; saving copies `monitor.leave` into `scoring.monthly.leave`.

## Privacy
- `lib/admin/projections.ts` defines what the teacher and monitor APIs may return. Teachers never get red flags; monitors get red flags (to decide them) and only the audit counts that feed their Accuracy — never red-flag cases or admin actions, the presence log or the audit trail. Tests check this.

## Not built
- No network calls: `AdminApi` runs against an in-memory mock in the browser (rebuilt from the server's "now"). The SSE stream is simulated from the Dev bar. Recording playback is the monitor page's simulated surface.
- Range filters apply to the KPI tiles and the Teachers/Monitors tables; red flags, audits, reviews and concerns always show everything open (most urgent first) with a filter for the rest.
