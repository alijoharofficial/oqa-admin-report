'use client';

import { useCallback, useEffect, useState } from 'react';

/** Loads a detail payload from the data layer while a drawer is open; `reload` after an action. */
export function useDetail<T>(load: (() => Promise<T>) | null, deps: unknown[]): { data: T | null; reload: () => Promise<void>; error: string | null } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load ?? (async () => null as T), deps);
  const reload = useCallback(async () => {
    if (!load) return;
    try {
      setData(await run());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  useEffect(() => {
    if (!load) {
      setData(null);
      return;
    }
    let live = true;
    run()
      .then((d) => live && (setData(d), setError(null)))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  return { data, reload, error };
}
