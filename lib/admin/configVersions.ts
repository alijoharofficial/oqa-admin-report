import { scoringConfig, type ScoringConfig } from '@/lib/report/config';
import { helpTexts } from '@/lib/report/helpTexts';
import { disputeReasons } from '@/lib/report/labels';
import type { SignalId } from '@/lib/report/types';
import { monitorConfig, type MonitorConfig } from '@/lib/monitor/config';
import { monitorHelpTexts } from '@/lib/monitor/helpTexts';
import { negativeSignLabels, rejectReasonLabels } from '@/lib/monitor/labels';
import type { NegativeSign, RejectReason } from '@/lib/monitor/types';
import { round2 } from '@/lib/report/derive';
import { adminHelpTexts, type AdminHelpTexts } from './helpTexts';

/**
 * Everything the admin can change in Settings. Saving creates a new version
 * with an effective date; each class keeps the version it was scored with.
 */
export interface AppConfig {
  scoring: ScoringConfig;
  monitor: MonitorConfig;
  helpTexts: Record<string, string>;
  monitorHelpTexts: Record<string, string>;
  adminHelpTexts: AdminHelpTexts;
  disputeReasons: Record<SignalId, readonly string[]>;
  rejectReasons: Record<RejectReason, string>;
  negativeSigns: Record<NegativeSign, string>;
}

export interface ConfigVersion {
  version: number;
  /** YYYY-MM-DD: classes on or after this date are scored with it. */
  effectiveFrom: string;
  createdAt: string;
  createdBy: string;
  note: string;
  config: AppConfig;
}

export function defaultAppConfig(): AppConfig {
  return structuredClone({
    scoring: scoringConfig as ScoringConfig,
    monitor: monitorConfig as MonitorConfig,
    helpTexts: { ...helpTexts },
    monitorHelpTexts: { ...monitorHelpTexts },
    adminHelpTexts: { ...adminHelpTexts },
    disputeReasons: disputeReasons as Record<SignalId, readonly string[]>,
    rejectReasons: { ...rejectReasonLabels },
    negativeSigns: { ...negativeSignLabels },
  });
}

/* ---------- Validation ---------- */

export interface WeightGroup {
  id: string;
  label: string;
  weights: Record<string, number>;
}

export function weightGroups(c: AppConfig): WeightGroup[] {
  return [
    { id: 'scoring.weights.held', label: 'Class score — held class', weights: c.scoring.weights.held },
    { id: 'scoring.weights.noClass', label: 'Class score — no class (no-show)', weights: c.scoring.weights.noClass },
    { id: 'scoring.weights.heldWithQuality', label: 'Class score — with teaching quality', weights: c.scoring.weights.heldWithQuality },
    { id: 'monitor.weights', label: 'Monitor review quality', weights: c.monitor.weights },
  ];
}

/** Sum of a weight group in whole percent (avoids 0.1 + 0.2 float noise). */
export function weightTotalPct(weights: Record<string, number>): number {
  return round2(Object.values(weights).reduce((s, w) => s + w * 100, 0));
}

export interface ConfigError {
  path: string;
  message: string;
}

/** Save is blocked while this returns anything. */
export function validateConfig(c: AppConfig): ConfigError[] {
  const errors: ConfigError[] = [];
  for (const g of weightGroups(c)) {
    const total = weightTotalPct(g.weights);
    if (total !== 100) errors.push({ path: g.id, message: `${g.label}: weights add up to ${total}%, not 100%.` });
    for (const [k, w] of Object.entries(g.weights))
      if (!(w >= 0 && w <= 1)) errors.push({ path: `${g.id}.${k}`, message: `${g.label}: ${k} must be between 0% and 100%.` });
  }
  const a = c.monitor.audit;
  for (const [k, v] of Object.entries({ randomRate: a.randomRate, overturnedBeforeRate: a.overturnedBeforeRate }))
    if (!(v >= 0 && v <= 1)) errors.push({ path: `monitor.audit.${k}`, message: 'Audit rates must be between 0% and 100%.' });
  const tiers = c.monitor.salaryDeductionTiers;
  for (let i = 1; i < tiers.length; i++)
    if (tiers[i]!.below <= tiers[i - 1]!.below)
      errors.push({ path: 'monitor.salaryDeductionTiers', message: 'Salary tiers must go from the lowest score up.' });
  const t = c.monitor.timeliness;
  if (!(t.reviewWithinHours < c.monitor.escalateAfterHours && c.monitor.escalateAfterHours < c.monitor.missedReviewHours))
    errors.push({ path: 'monitor.escalateAfterHours', message: 'Deadlines must go overdue → escalated → missed.' });
  return errors;
}

/* ---------- Versions ---------- */

export function initialVersions(createdAt: string): ConfigVersion[] {
  return [{ version: 1, effectiveFrom: '2026-01-01', createdAt, createdBy: 'System', note: 'Initial rules', config: defaultAppConfig() }];
}

/** Appends a new version. Throws if the config is invalid (the form blocks this first). */
export function saveConfigVersion(
  history: ConfigVersion[],
  config: AppConfig,
  meta: { effectiveFrom: string; createdAt: string; createdBy: string; note: string },
): ConfigVersion[] {
  const errors = validateConfig(config);
  if (errors.length) throw new Error(errors[0]!.message);
  const version = Math.max(0, ...history.map((v) => v.version)) + 1;
  return [...history, { version, ...meta, config: structuredClone(config) }];
}

export function versionById(history: ConfigVersion[], version: number): ConfigVersion {
  return history.find((v) => v.version === version) ?? history[0]!;
}

/** The version in force on a date (YYYY-MM-DD): latest effectiveFrom ≤ date, then highest number. */
export function versionForDate(history: ConfigVersion[], date: string): ConfigVersion {
  const eligible = history.filter((v) => v.effectiveFrom <= date);
  const pool = eligible.length ? eligible : history;
  return [...pool].sort((a, b) => (a.effectiveFrom === b.effectiveFrom ? b.version - a.version : b.effectiveFrom.localeCompare(a.effectiveFrom)))[0]!;
}

/** The version shown on the page right now (the newest in force today). */
export function currentVersion(history: ConfigVersion[], today: string): ConfigVersion {
  return versionForDate(history, today);
}

/* ---------- Generic path editing for the Settings form ---------- */

export function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
}

/** Immutable set: returns a copy with `path` changed. Array indexes are numbers in the path. */
export function setPath<T>(obj: T, path: string, value: unknown): T {
  const [head, ...rest] = path.split('.');
  const src = obj as unknown as Record<string, unknown> | unknown[];
  const copy: Record<string, unknown> | unknown[] = Array.isArray(src) ? [...src] : { ...src };
  (copy as Record<string, unknown>)[head!] = rest.length ? setPath((src as Record<string, unknown>)[head!], rest.join('.'), value) : value;
  return copy as T;
}
