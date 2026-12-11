'use client';

import { createContext, useContext } from 'react';
import type { AdminApi, AdminView } from '@/lib/data/adminApi';
import type { AdminHelpId } from '@/lib/admin/helpTexts';

export type TabId = 'today' | 'red-flags' | 'audits' | 'reviews' | 'concerns' | 'teachers' | 'monitors' | 'month-end';

export type Panel =
  | { type: 'redFlag'; id: string }
  | { type: 'audit'; id: string }
  | { type: 'issue'; id: string }
  | { type: 'teacher'; id: string }
  | { type: 'monitor'; id: string }
  | { type: 'settings' }
  | { type: 'guide' };

export interface Filters {
  redFlags: 'open' | 'all';
  audits: 'pending' | 'all';
  reviews: 'all' | 'overdue' | 'escalated' | 'missed';
  concerns: 'open' | 'all';
}

export interface AdminCtx {
  api: AdminApi;
  view: AdminView;
  /** Re-fetch the view after an action or a stream event. */
  refresh: () => Promise<void>;
  tab: TabId;
  setTab: (t: TabId) => void;
  filters: Filters;
  setFilters: (f: Partial<Filters>) => void;
  openPanel: (p: Panel | null) => void;
  openClass: (id: string) => void;
  openReassign: (classId: string) => void;
  openReviewMyself: (classId: string) => void;
  /** Row ids that just changed (stream / action) and should pulse once. */
  highlight: Set<string>;
  flash: (id: string) => void;
  /** Run an action: shows a toast on success or failure, then refreshes. */
  run: <T>(fn: () => Promise<T>, success: string | ((r: T) => string)) => Promise<T | undefined>;
  help: (id: AdminHelpId) => string;
  month: string;
  setMonth: (m: string) => void;
}

const Ctx = createContext<AdminCtx | null>(null);
export const AdminProvider = Ctx.Provider;

export function useAdmin(): AdminCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAdmin must be used inside AdminProvider');
  return v;
}
