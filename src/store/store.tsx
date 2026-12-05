import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { AppData } from '../types';
import { createSeedData } from '../data/seed';
import { migrateData } from './migrate';

const STORAGE_KEY = 'rota-desk.v1';

interface StoreValue {
  data: AppData;
  update: (recipe: (draft: AppData) => AppData) => void;
  replace: (next: AppData) => void;
  reset: () => void;
  /** ISO timestamp of the last successful local save. */
  lastSaved: string | null;
}

const StoreContext = createContext<StoreValue | null>(null);

function looksLikeData(value: unknown): value is AppData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AppData>;
  return (
    Array.isArray(candidate.pods) &&
    Array.isArray(candidate.employees) &&
    Array.isArray(candidate.brands) &&
    Array.isArray(candidate.processes) &&
    Array.isArray(candidate.assignments) &&
    Array.isArray(candidate.timeOff) &&
    Array.isArray(candidate.holidays)
  );
}

function loadInitial(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (looksLikeData(parsed)) return migrateData(parsed);
    }
  } catch {
    // Corrupt local state should never block the app; fall back to the seed.
  }
  return createSeedData();
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<AppData>(() => loadInitial());
  const [lastSaved, setLastSaved] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      setLastSaved(new Date().toISOString());
    } catch {
      // Storage full or blocked: keep working in memory.
    }
  }, [data]);

  const update = useCallback((recipe: (draft: AppData) => AppData) => {
    setData((current) => recipe(current));
  }, []);

  const replace = useCallback((next: AppData) => {
    setData(looksLikeData(next) ? migrateData(next) : next);
  }, []);

  const reset = useCallback(() => setData(createSeedData()), []);

  const value = useMemo<StoreValue>(
    () => ({ data, update, replace, reset, lastSaved }),
    [data, update, replace, reset, lastSaved],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore must be used inside StoreProvider');
  return value;
}
