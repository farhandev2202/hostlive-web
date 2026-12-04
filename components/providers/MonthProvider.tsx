"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function currentJakartaMonth(): string {
  return new Date()
    .toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
    .slice(0, 7);
}

interface MonthContextValue {
  month: string;
  setMonth: (value: string) => void;
}

const MonthContext = createContext<MonthContextValue | null>(null);

export function MonthProvider({ children }: { children: React.ReactNode }) {
  const [month, setMonthState] = useState<string>(currentJakartaMonth);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('hostlive:month');
      if (saved && MONTH_RE.test(saved)) setMonthState(saved);
    } catch {
      /* ignore */
    }
  }, []);

  const setMonth = useCallback((value: string) => {
    if (!MONTH_RE.test(value)) return;
    setMonthState(value);
    try {
      window.localStorage.setItem('hostlive:month', value);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo(() => ({ month, setMonth }), [month, setMonth]);

  return <MonthContext.Provider value={value}>{children}</MonthContext.Provider>;
}

export function useMonth(): MonthContextValue {
  const ctx = useContext(MonthContext);
  if (!ctx) throw new Error('useMonth harus dipakai di dalam MonthProvider.');
  return ctx;
}
