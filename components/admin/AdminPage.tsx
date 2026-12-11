'use client';

import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chip } from '@/components/ui/Chip';
import { TabList } from '@/components/ui/Tabs';
import { ToastProvider, useToast } from '@/components/ui/Toast';
import { createMockAdminApi, type AdminView } from '@/lib/data/adminApi';
import { adminScenarioIds, adminScenarioLabels, type AdminScenarioId } from '@/lib/data/adminMocks';
import type { RangeId } from '@/lib/admin/stats';
import type { StreamEvent } from '@/lib/admin/types';
import { AdminProvider, type AdminCtx, type Filters, type Panel, type TabId } from './AdminContext';
import { AdminHeader } from './AdminHeader';
import { ClassReportModal } from './ClassReportModal';
import { AuditDrawer } from './drawers/AuditDrawer';
import { GuideDrawer } from './drawers/GuideDrawer';
import { IssueDrawer } from './drawers/IssueDrawer';
import { MonitorDrawer, TeacherDrawer } from './drawers/PeopleDrawers';
import { RedFlagDrawer } from './drawers/RedFlagDrawer';
import { ReassignDialog, ReviewMyselfModal } from './drawers/ReviewModals';
import { SettingsDrawer } from './drawers/SettingsDrawer';
import { AuditsTab } from './tabs/AuditsTab';
import { ConcernsTab } from './tabs/ConcernsTab';
import { MonthEndTab } from './tabs/MonthEndTab';
import { MonitorsTab, TeachersTab } from './tabs/PeopleTabs';
import { RedFlagsTab } from './tabs/RedFlagsTab';
import { ReviewsTab } from './tabs/ReviewsTab';
import { TodayTab } from './tabs/TodayTab';

const devEnabled = process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_SHOW_SCENARIOS === '1';

const tabIds: TabId[] = ['today', 'red-flags', 'audits', 'reviews', 'concerns', 'teachers', 'monitors', 'month-end'];
const panelTypes = ['redFlag', 'audit', 'issue', 'teacher', 'monitor', 'settings', 'guide'] as const;

interface UrlState {
  tab: TabId;
  panel: Panel | null;
  classId: string | null;
}

/** ?tab=red-flags&open=redFlag:case-c-2001&class=c-2001&scenario=… */
function readUrl(): Partial<UrlState> {
  if (typeof window === 'undefined') return {};
  const p = new URLSearchParams(window.location.search);
  const tab = p.get('tab') as TabId | null;
  const open = p.get('open');
  let panel: Panel | null = null;
  if (open) {
    const [type, id] = open.split(':') as [Panel['type'], string | undefined];
    if ((panelTypes as readonly string[]).includes(type)) panel = (type === 'settings' || type === 'guide' ? { type } : id ? { type, id } : null) as Panel | null;
  }
  return { tab: tab && tabIds.includes(tab) ? tab : undefined, panel, classId: p.get('class') };
}

function writeUrl(s: UrlState, scenario: AdminScenarioId | null) {
  const p = new URLSearchParams();
  if (s.tab !== 'today') p.set('tab', s.tab);
  if (s.panel) p.set('open', 'id' in s.panel ? `${s.panel.type}:${s.panel.id}` : s.panel.type);
  if (s.classId) p.set('class', s.classId);
  if (scenario) p.set('scenario', scenario);
  const q = p.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}`);
}

function DevPanel({ scenario, onScenario, onSimulate }: { scenario: AdminScenarioId; onScenario: (s: AdminScenarioId) => void; onSimulate: (k: StreamEvent['type']) => void }) {
  if (!devEnabled) return null;
  return (
    <div className="fixed bottom-3 right-3 z-40">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-ink/30 bg-card/95 px-3 py-1.5 text-xs text-muted shadow-card backdrop-blur">
        <span className="font-semibold uppercase tracking-wide">Dev</span>
        <select aria-label="Mock scenario" value={scenario} onChange={(e) => onScenario(e.target.value as AdminScenarioId)} className="h-8 rounded-full bg-soft px-2 text-xs text-ink focus:outline-none">
          {adminScenarioIds.map((id) => (
            <option key={id} value={id}>
              {adminScenarioLabels[id]}
            </option>
          ))}
        </select>
        <select
          aria-label="Simulate a stream event"
          value=""
          onChange={(e) => e.target.value && onSimulate(e.target.value as StreamEvent['type'])}
          className="h-8 rounded-full bg-soft px-2 text-xs text-ink focus:outline-none"
        >
          <option value="">Simulate stream…</option>
          <option value="red_flag">New red flag</option>
          <option value="escalation">Escalation</option>
          <option value="urgent_concern">Urgent concern</option>
        </select>
      </div>
    </div>
  );
}

function AdminScreen({ initial, serverNow, scenario, onScenario }: { initial: AdminView; serverNow: number; scenario: AdminScenarioId; onScenario: (s: AdminScenarioId) => void }) {
  const toast = useToast();
  const api = useMemo(() => createMockAdminApi(scenario, serverNow), [scenario, serverNow]);
  const [view, setView] = useState<AdminView>(initial);
  const [range, setRange] = useState<{ id: RangeId; custom?: { from: string; to: string } }>({ id: 'week' });
  const [month, setMonth] = useState(initial.monthEnd.month);
  const [tab, setTabState] = useState<TabId>('today');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [classId, setClassId] = useState<string | null>(null);
  const [reassign, setReassign] = useState<string | null>(null);
  const [reviewMyself, setReviewMyself] = useState<string | null>(null);
  const [filters, setFiltersState] = useState<Filters>({ redFlags: 'open', audits: 'pending', reviews: 'all', concerns: 'open' });
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const loaded = useRef(false);
  const initialUrl = useRef<Partial<UrlState> | null>(null);

  const refresh = useCallback(async () => {
    setView(await api.getView(range, month));
  }, [api, range, month]);

  // Range or month change → reload.
  useEffect(() => {
    if (!loaded.current) return;
    void refresh();
  }, [refresh]);

  // First load in the browser: URL state, or the scenario's focus.
  useEffect(() => {
    // Read once: in dev, effects run twice and the URL sync below may already have rewritten it.
    const u = (initialUrl.current ??= readUrl());
    const f = initial.focus;
    setTabState(u.tab ?? (f?.tab as TabId | undefined) ?? 'today');
    setPanel(u.panel ?? (f?.item ? { type: 'audit', id: f.item } : null));
    setClassId(u.classId ?? null);
    loaded.current = true;
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the URL in step (replaceState only, never navigates).
  useEffect(() => {
    if (!loaded.current) return;
    writeUrl({ tab, panel, classId }, scenario === 'normal-day' && !new URLSearchParams(window.location.search).get('scenario') ? null : scenario);
  }, [tab, panel, classId, scenario]);

  const flash = useCallback((id: string) => {
    setHighlight((h) => new Set(h).add(id));
    window.setTimeout(
      () =>
        setHighlight((h) => {
          const n = new Set(h);
          n.delete(id);
          return n;
        }),
      2000,
    );
  }, []);

  // Live stream: refresh, pulse the row and tell the admin.
  useEffect(
    () =>
      api.subscribe(async (e) => {
        await refresh();
        if (e.type === 'red_flag') {
          flash(e.caseId);
          toast('New red flag detected', 'warning');
        } else if (e.type === 'escalation') {
          flash(e.classId);
          toast('A review was escalated', 'warning');
        } else {
          flash(e.issueId);
          toast('Urgent concern raised', 'warning');
        }
      }),
    [api, refresh, flash, toast],
  );

  const run: AdminCtx['run'] = useCallback(
    async (fn, success) => {
      try {
        const r = await fn();
        toast(typeof success === 'function' ? success(r) : success);
        await refresh();
        return r;
      } catch (e) {
        toast((e as Error).message, 'warning');
        return undefined;
      }
    },
    [toast, refresh],
  );

  const ctx: AdminCtx = {
    api,
    view,
    refresh,
    tab,
    setTab: (t) => {
      setTabState(t);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    filters,
    setFilters: (f) => setFiltersState((x) => ({ ...x, ...f })),
    openPanel: setPanel,
    openClass: setClassId,
    openReassign: setReassign,
    openReviewMyself: setReviewMyself,
    highlight,
    flash,
    run,
    help: (id) => view.config.config.adminHelpTexts[id] ?? '',
    month,
    setMonth,
  };

  const c = view.counters;
  const badge = (n: number, tone: 'danger' | 'warning' | 'auto' = 'auto') => (n ? <Chip tone={tone} size="sm">{n}</Chip> : undefined);
  const late = view.reviews.filter((r) => r.bucket !== 'on_time').length;
  const close = () => setPanel(null);
  const P = panel;

  return (
    <AdminProvider value={ctx}>
      <AdminHeader range={range} onRange={setRange} />
      <main className="mx-auto max-w-7xl px-4 pb-24 pt-4 sm:px-6 sm:pb-16">
        <TabList<TabId>
          label="Admin areas"
          idPrefix="admin"
          value={tab}
          onChange={ctx.setTab}
          tabs={[
            { id: 'today', label: 'Today', badge: badge(view.actions.length, view.actions.some((a) => a.kind === 'red_flag') ? 'danger' : 'auto') },
            { id: 'red-flags', label: 'Red flags', badge: badge(c.redFlags, 'danger') },
            { id: 'audits', label: 'Audits', badge: badge(c.audits) },
            { id: 'reviews', label: 'Reviews', badge: badge(late, 'warning') },
            { id: 'concerns', label: 'Concerns & complaints', badge: badge(c.concerns) },
            { id: 'teachers', label: 'Teachers' },
            { id: 'monitors', label: 'Monitors' },
            { id: 'month-end', label: 'Month-end', badge: view.monthEnd.blockers.length ? badge(view.monthEnd.blockers.length, 'danger') : undefined },
          ]}
        />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            role="tabpanel"
            id={`admin-panel-${tab}`}
            aria-labelledby={`admin-tab-${tab}`}
            tabIndex={-1}
            className="pt-5 focus:outline-none"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            {tab === 'today' ? <TodayTab /> : null}
            {tab === 'red-flags' ? <RedFlagsTab /> : null}
            {tab === 'audits' ? <AuditsTab /> : null}
            {tab === 'reviews' ? <ReviewsTab /> : null}
            {tab === 'concerns' ? <ConcernsTab /> : null}
            {tab === 'teachers' ? <TeachersTab /> : null}
            {tab === 'monitors' ? <MonitorsTab /> : null}
            {tab === 'month-end' ? <MonthEndTab /> : null}
          </motion.div>
        </AnimatePresence>
      </main>

      <RedFlagDrawer id={P?.type === 'redFlag' ? P.id : null} onClose={close} />
      <AuditDrawer id={P?.type === 'audit' ? P.id : null} onClose={close} />
      <IssueDrawer id={P?.type === 'issue' ? P.id : null} onClose={close} />
      <TeacherDrawer id={P?.type === 'teacher' ? P.id : null} onClose={close} />
      <MonitorDrawer id={P?.type === 'monitor' ? P.id : null} onClose={close} />
      <SettingsDrawer open={P?.type === 'settings'} onClose={close} />
      <GuideDrawer open={P?.type === 'guide'} onClose={close} />
      <ReassignDialog classId={reassign} onClose={() => setReassign(null)} />
      <ReviewMyselfModal classId={reviewMyself} onClose={() => setReviewMyself(null)} />
      <ClassReportModal classId={classId} onClose={() => setClassId(null)} />
      <DevPanel scenario={scenario} onScenario={onScenario} onSimulate={(k) => void api.simulate?.(k)} />
    </AdminProvider>
  );
}

export function AdminPage({ data }: { data: { view: AdminView; serverNow: number; scenario: AdminScenarioId } }) {
  const [state, setState] = useState(data);
  // Dev scenario switch: rebuild the mock in place (no navigation).
  const onScenario = (s: AdminScenarioId) => {
    const api = createMockAdminApi(s, state.serverNow);
    void api.getView({ id: 'week' }).then((view) => {
      window.history.replaceState(null, '', `${window.location.pathname}?scenario=${s}`);
      setState({ view, serverNow: state.serverNow, scenario: s });
    });
  };
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AdminScreen key={state.scenario} initial={state.view} serverNow={state.serverNow} scenario={state.scenario} onScenario={onScenario} />
      </ToastProvider>
    </MotionConfig>
  );
}
