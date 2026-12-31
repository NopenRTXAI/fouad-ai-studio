'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from './api';
import type { Asset, Job, JobStatus } from './types';

export const isTerminal = (s: JobStatus) => s === 'succeeded' || s === 'failed' || s === 'cancelled';
export const isActive = (s: JobStatus) => s === 'queued' || s === 'running';

interface UseAsyncState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

/** Loads async data with loading/error state and a silent reload function. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], opts: { enabled?: boolean } = {}): UseAsyncState<T> & { reload: (silent?: boolean) => Promise<T | null> } {
  const [state, setState] = useState<UseAsyncState<T>>({ data: null, error: null, loading: true });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const reload = useCallback(
    async (silent = false) => {
      if (!silent) setState((s) => ({ ...s, loading: true, error: null }));
      try {
        const data = await fn();
        if (mounted.current) setState({ data, error: null, loading: false });
        return data;
      } catch (e) {
        if (mounted.current) setState((s) => ({ ...s, error: errorMessage(e), loading: false }));
        return null;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    deps,
  );
  useEffect(() => {
    if (opts.enabled !== false) void reload();
  }, [reload, opts.enabled]);
  return { ...state, reload };
}

/** Polls jobs by id every 1.5s until all are terminal. `assets` holds finished outputs. */
export function useJobs(ids: string[], intervalMs = 1500): { jobs: Job[]; byId: Record<string, Job>; assets: Record<string, Asset>; active: boolean } {
  const key = Array.from(new Set(ids)).sort().join(',');
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const [assets, setAssets] = useState<Record<string, Asset>>({});
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      try {
        const d = await api.get<{ jobs: Job[]; assets: Asset[] }>(`/api/jobs?ids=${encodeURIComponent(key)}`);
        if (cancelled) return;
        setJobs((prev) => {
          const next = { ...prev };
          for (const j of d.jobs) next[j.id] = j;
          return next;
        });
        setAssets((prev) => {
          const next = { ...prev };
          for (const a of d.assets ?? []) next[a.id] = a;
          return next;
        });
        const hasActive = d.jobs.some((j) => isActive(j.status));
        if (hasActive) timer = setTimeout(tick, intervalMs);
      } catch {
        timer = setTimeout(tick, intervalMs * 2);
      }
    };
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [key, intervalMs]);
  const list = key ? key.split(',').map((id) => jobs[id]).filter(Boolean) : [];
  return { jobs: list, byId: jobs, assets, active: list.some((j) => isActive(j.status)) };
}

/** Global indicator: jobs currently queued or running for the user. */
export function useActiveJobs(intervalMs = 2500): Job[] {
  const [jobs, setJobs] = useState<Job[]>([]);
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      try {
        const d = await api.get<{ jobs: Job[] }>('/api/jobs?active=1&limit=12');
        if (cancelled) return;
        setJobs(d.jobs);
      } catch {
        /* unauthenticated or offline */
      }
      timer = setTimeout(tick, intervalMs);
    };
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [intervalMs]);
  return jobs;
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export function useLocalStorage<T>(key: string, initial: T): [T, (v: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setValue(JSON.parse(raw) as T);
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = useCallback(
    (v: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const next = typeof v === 'function' ? (v as (p: T) => T)(prev) : v;
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* storage full */
        }
        return next;
      });
    },
    [key],
  );
  return [value, set];
}

/** Reads a once-only value stored by another page (e.g. assistant → video draft) and clears it. */
export function takeStoredDraft<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    localStorage.removeItem(key);
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function storeDraft(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}
