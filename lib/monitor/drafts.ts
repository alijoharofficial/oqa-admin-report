import { draftHasInput } from './requirements';
import type { Observation, ReviewDraft } from './types';

/** What is autosaved per session ID (on this device). */
export interface SavedDraft {
  draft: ReviewDraft;
  observation: Observation;
  savedAt: number;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const key = (id: string) => `oqa-monitor-review:${id}`;

export function saveDraft(store: KeyValueStore, id: string, data: SavedDraft): void {
  try {
    store.setItem(key(id), JSON.stringify(data));
  } catch {
    // Storage full or blocked: drafts are a convenience, never fatal.
  }
}

export function loadDraft(store: KeyValueStore, id: string): SavedDraft | null {
  try {
    const raw = store.getItem(key(id));
    if (!raw) return null;
    const v = JSON.parse(raw) as SavedDraft;
    return v && v.draft && v.observation ? v : null;
  } catch {
    return null;
  }
}

export function clearDraft(store: KeyValueStore, id: string): void {
  try {
    store.removeItem(key(id));
  } catch {
    /* ignore */
  }
}

/**
 * Warn before switching classes when this review has input that hasn't been
 * submitted (the draft is kept, but the monitor should know they're leaving it).
 */
export function shouldWarnOnSwitch(draft: ReviewDraft, observation: Observation, submitted: boolean): boolean {
  if (submitted) return false;
  return draftHasInput(draft) || observation.watched.length > 0;
}

/** A simple in-memory store (tests, and when localStorage is unavailable). */
export function memoryStore(): KeyValueStore {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}
