# Admin portal — quranacademy.live

One page where the admin sees what needs action today, in priority order, and clears each item in a few clicks: red flags, audits of monitor reviews, overdue and missed reviews, teacher concerns and parent complaints, and month-end sign-off.

Route: **`/admin`** (the site root redirects there). Everything happens on this one page: 8 tabs, drawers and full-screen modals. Switching tabs or opening an item only updates the URL with `history.replaceState` (`?tab=…&open=…&class=…`), so links can be shared and reopened.

Built on the **Teacher report** (`OQA-Teacher-Report`) and **Monitor review** (`OQA-Monitor-Report`) design system and engines. This repo was empty, so the monitor repo (which already carries the teacher's tokens, UI kit and `lib/report` engine) was brought over and reused as is: `app/globals.css`, `components/ui`, `ScoreRing`, `ComponentBars`, `ClassTimeline`, the monitor's `PlayerCard`, `EvidenceTabs`, `ReviewForm`, `ReviewProvider`, `ReviewBars`, `calculateScore`, `calculateReviewedScore`, `calculateMonitorReviewScore`, `scoringConfig` and `monitorConfig`. Their unit tests still pass here.

## Run

```bash
npm install
npm run dev        # http://localhost:3000/admin
npm test           # Vitest: teacher + monitor engines, and the admin rules (lib/admin/__tests__)
npm run typecheck
npm run build
```

### Mock scenarios

Add `?scenario=` to the URL, or use the **Dev** bar in the bottom-right (development, or production with `NEXT_PUBLIC_SHOW_SCENARIOS=1`). Switching never navigates. The Dev bar can also **simulate a stream event** (new red flag, escalation, urgent concern): the row pulses and a toast appears.

| `?scenario=` | What it shows |
|---|---|
| `normal-day` | A few audits pending, no red flags |
| `red-flag-open` | One confirmed red flag waiting for action, one rejected red flag to double-check |
| `audit-overturn` | Opens an audit where one decision (an accepted dispute) and one rating are overturned: Accuracy 5 → 1, review quality and class score before → after |
| `overdue` | 3 overdue, 1 escalated, 1 missed review |
| `complaints` | One urgent teacher concern (safeguarding) and one parent complaint |
| `month-end-blocked` | Last month has 2 classes with open reviews, so sign-off is blocked |
| `month-end-ready` | Last month is ready to sign off, with teachers and monitors in every deduction tier |

Mock data: 12 teachers, 4 monitors, 30 students and about 120 classes from the start of last month to now (so month-end always has a full month), generated deterministically from the server's "now".

## The page

- **Header** — date range (Today · Yesterday · This week · This month · Custom), four action counters (click opens that tab, filtered), search (teacher, student, monitor, class ID), Admin guide, Settings.
- **Today** — "Needs your action" (red flags → overdue/missed reviews → urgent concerns → parent complaints → audits), each with its button; daily digest for yesterday; KPI tiles.
- **Red flags** — table → drawer with the recording jumped to the moment, the excerpt, the monitor's decision and note, and the action form (actions, parent contacted + when, required note, overturn, close).
- **Audits** — sampled queue → split drawer: recording, presence log, jump-to links and evidence on the left; agree/overturn, your ratings and a live before → after preview on the right.
- **Reviews** — overdue / escalated / missed, with Reassign or Review myself (the monitor's form, full screen). Shows how many class scores are still provisional.
- **Concerns & complaints** — teacher concerns and parent complaints (urgent pinned first) → drawer with the class, the monitor's finding, status, response and parent-contact log.
- **Teachers / Monitors** — tables → drawers with history, part averages, recent classes, feedback, warnings, overturns, notes and actions.
- **Month-end** — per-person averages, tier, leave, adjustments (reason required), blockers banner, sign-off (locks the month) and CSV/XLSX export.
- **Class report** (full-screen, from anywhere) — facts, recording and timeline, red flags, evidence tabs, both score receipts, the monitor's review, admin overrides and the full audit trail.
- **Settings** — versioned config: weights (must total 100%), thresholds, deadlines, alert rules, audit rates, salary tiers, leave rules, the teaching-quality switch, all help texts, reason lists and negative signs; version history.

ⓘ texts are in `lib/admin/helpTexts.ts` (`adminHelpTexts`) and are editable in Settings.

## Structure

```
app/admin/page.tsx           server route, first load
lib/admin/                   pure admin rules (no UI)
  scores.ts                  class score, review quality, review buckets, missed reviews
  auditDecisions.ts audit.ts what an audit can overturn, Accuracy counts, live impact, sampling
  actions.ts                 red-flag action, audit, reassign, overrides (all write the audit trail)
  monthEnd.ts xlsx.ts        tiers, leave, blockers, sign-off, CSV / XLSX export
  stats.ts                   ranges, teacher/monitor rows, counters, digest, KPIs, action list
  configVersions.ts          AppConfig, validation, versions
  projections.ts             what the teacher and monitor APIs may see
  __tests__/admin.test.ts
lib/data/
  adminApi.ts                data-access module (AdminApi + mock implementation + fetch sketch)
  adminMocks.ts              mock database and scenarios
components/admin/            AdminPage, header, tabs/, drawers/, ClassReportModal, ClassEvidence
```

## Connecting the real API

`AdminApi` in `lib/data/adminApi.ts` has one method per endpoint (named in its comment: `GET /api/admin/red-flags`, `POST /api/admin/audits/:reviewId`, `GET /api/admin/month-end?month=`, `SSE /api/admin/stream`, …). The page only talks to that interface. Replace `createMockAdminApi` with a fetch-based implementation (`httpAdminApi` sketches the pattern) and keep the return shapes. Every action returns `{ item, scores }`; the page never calculates final values itself — it only uses the shared engines for live previews (audit impact, red-flag overturn).

See `docs/DECISIONS.md` for the choices made where the brief was open.
