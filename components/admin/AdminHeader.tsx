'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { cn } from '@/lib/cn';
import { rangeLabels, type RangeId } from '@/lib/admin/stats';
import type { SearchEntry } from '@/lib/data/adminApi';
import type { AdminHelpId } from '@/lib/admin/helpTexts';
import { useAdmin, type Filters, type TabId } from './AdminContext';
import { AdminInfoTip, inputClass } from './parts';

/** Range picker: Today · Yesterday · This week · This month · Custom (two dates). */
function RangePicker({ value, onChange }: { value: { id: RangeId; custom?: { from: string; to: string } }; onChange: (v: { id: RangeId; custom?: { from: string; to: string } }) => void }) {
  const { view } = useAdmin();
  const [custom, setCustom] = useState(value.custom ?? { from: view.range.from, to: view.range.to });
  const ids: RangeId[] = ['today', 'yesterday', 'week', 'month', 'custom'];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label="Date range" className="inline-flex rounded-full bg-soft p-1">
        {ids.map((id) => {
          const on = value.id === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(id === 'custom' ? { id, custom } : { id })}
              className={cn('rounded-full px-3 py-1 text-xs font-medium transition', on ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink')}
            >
              {rangeLabels[id]}
            </button>
          );
        })}
      </div>
      {value.id === 'custom' ? (
        <span className="inline-flex items-center gap-1.5 text-xs">
          <label className="sr-only" htmlFor="range-from">From</label>
          <input
            id="range-from"
            type="date"
            value={custom.from}
            max={custom.to}
            onChange={(e) => {
              const c = { ...custom, from: e.target.value };
              setCustom(c);
              onChange({ id: 'custom', custom: c });
            }}
            className={cn(inputClass, 'h-8 w-auto px-2 text-xs')}
          />
          <span className="text-muted">to</span>
          <label className="sr-only" htmlFor="range-to">To</label>
          <input
            id="range-to"
            type="date"
            value={custom.to}
            min={custom.from}
            onChange={(e) => {
              const c = { ...custom, to: e.target.value };
              setCustom(c);
              onChange({ id: 'custom', custom: c });
            }}
            className={cn(inputClass, 'h-8 w-auto px-2 text-xs')}
          />
        </span>
      ) : null}
    </div>
  );
}

/** Global search: teacher, student, monitor or class ID. Opens the right drawer or the class report. */
function GlobalSearch() {
  const { view, openPanel, openClass } = useAdmin();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return view.search.filter((e) => e.label.toLowerCase().includes(s) || e.detail.toLowerCase().includes(s) || e.id.toLowerCase() === s).slice(0, 8);
  }, [q, view.search]);

  useEffect(() => {
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const pick = (e: SearchEntry) => {
    setOpen(false);
    setQ('');
    if (e.kind === 'teacher') openPanel({ type: 'teacher', id: e.id });
    else if (e.kind === 'monitor') openPanel({ type: 'monitor', id: e.id });
    else if (e.kind === 'class') openClass(e.id);
    else {
      // A student: open their latest class.
      const name = e.label;
      const latest = view.search.find((x) => x.kind === 'class' && x.detail.includes(`→ ${name} `));
      if (latest) openClass(latest.id);
    }
  };
  const icon = { teacher: 'user', monitor: 'eye', student: 'user', class: 'calendar' } as const;

  return (
    <div ref={box} className="relative w-full sm:w-64">
      <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input
        type="search"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        aria-label="Search teacher, student, monitor or class ID"
        placeholder="Search teacher, student, class…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(results.length - 1, a + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === 'Enter' && results[active]) {
            e.preventDefault();
            pick(results[active]!);
          } else if (e.key === 'Escape') setOpen(false);
        }}
        className={cn(inputClass, 'h-9 rounded-full pl-8')}
      />
      {open && results.length ? (
        <ul id={listId} role="listbox" className="tooltip-in absolute right-0 top-full z-40 mt-2 w-full min-w-72 overflow-hidden rounded-xl border border-line bg-card py-1 shadow-pop">
          {results.map((r, i) => (
            <li
              key={`${r.kind}-${r.id}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(r);
              }}
              className={cn('flex cursor-pointer items-center gap-2 px-3 py-2 text-sm', i === active && 'bg-soft')}
            >
              <Icon name={icon[r.kind]} size={15} className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{r.label}</span>
                <span className="block truncate text-xs text-muted">{r.detail}</span>
              </span>
              <span className="text-[10px] uppercase tracking-wide text-muted">{r.kind}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const counterDefs: { key: keyof ReturnType<typeof useAdmin>['view']['counters']; emoji: string; label: string; tab: TabId; filter: Partial<Filters>; help: AdminHelpId }[] = [
  { key: 'redFlags', emoji: '🔴', label: 'Red flags to act on', tab: 'red-flags', filter: { redFlags: 'open' }, help: 'redFlags' },
  { key: 'audits', emoji: '🔍', label: 'Audits pending', tab: 'audits', filter: { audits: 'pending' }, help: 'audits' },
  { key: 'overdue', emoji: '⏰', label: 'Overdue reviews', tab: 'reviews', filter: { reviews: 'all' }, help: 'overdue' },
  { key: 'concerns', emoji: '✉️', label: 'Concerns & complaints', tab: 'concerns', filter: { concerns: 'open' }, help: 'concerns' },
];

export function AdminHeader({
  range,
  onRange,
}: {
  range: { id: RangeId; custom?: { from: string; to: string } };
  onRange: (r: { id: RangeId; custom?: { from: string; to: string } }) => void;
}) {
  const { view, setTab, setFilters, openPanel } = useAdmin();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-page/90 backdrop-blur supports-[backdrop-filter]:bg-page/75">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">quranacademy.live</p>
            <h1 className="font-serif text-2xl font-semibold leading-tight">Admin</h1>
          </div>
          <RangePicker value={range} onChange={onRange} />
        </div>
        <div className="flex w-full items-center gap-1 sm:w-auto">
          <GlobalSearch />
          <Button variant="ghost" size="sm" onClick={() => openPanel({ type: 'guide' })} aria-label="Admin guide">
            <Icon name="info" size={18} /> <span className="hidden lg:inline">Admin guide</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => openPanel({ type: 'settings' })} aria-label="Settings">
            <Icon name="settings" size={18} /> <span className="hidden lg:inline">Settings</span>
          </Button>
        </div>
        <ul className="flex w-full flex-wrap items-center gap-2" aria-label="Needs action">
          {counterDefs.map((c) => {
            const n = view.counters[c.key];
            return (
              <li key={c.key} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setFilters(c.filter);
                    setTab(c.tab);
                  }}
                  aria-label={`${c.label}: ${n}. Open`}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition hover:-translate-y-px',
                    n === 0
                      ? 'border-line bg-card text-muted'
                      : c.key === 'redFlags'
                        ? 'border-transparent bg-danger-soft text-danger'
                        : c.key === 'overdue'
                          ? 'border-transparent bg-warn-bg text-warn-ink'
                          : 'border-transparent bg-accent-soft text-accent',
                  )}
                >
                  <span aria-hidden>{c.emoji}</span>
                  <span className="tabular-nums font-semibold">{n}</span> {c.label}
                </button>
                <AdminInfoTip id={c.help} label={c.label} />
              </li>
            );
          })}
        </ul>
      </div>
    </header>
  );
}
