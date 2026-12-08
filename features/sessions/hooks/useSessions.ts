import { useState, useEffect, useCallback, useRef } from 'react';
import { getSessions } from '@/lib/api-service';
import type { Session, SessionFilters } from '../types';

export function useSessions(filters: SessionFilters = {}) {
  const month = filters.month;
  const [snapshot, setSnapshot] = useState<{ month?: string; sessions: Session[] } | null>(null);
  const [request, setRequest] = useState<{ month?: string; loading: boolean; error: string | null }>({ loading: true, error: null });
  const generation = useRef(0);

  const fetchSessions = useCallback(async () => {
    const id = ++generation.current;
    setRequest({ month, loading: true, error: null });
    try {
      const res = await getSessions('all', month);
      if (id !== generation.current) return;
      if (res.ok) {
        setSnapshot({ month, sessions: res.sessions });
        setRequest({ month, loading: false, error: null });
      } else {
        setRequest({ month, loading: false, error: res.err });
      }
    } catch {
      if (id === generation.current) setRequest({ month, loading: false, error: 'Gagal memuat data sesi.' });
    }
  }, [month]);

  useEffect(() => {
    void fetchSessions();
    return () => { ++generation.current; };
  }, [fetchSessions]);

  const sessions = snapshot && snapshot.month === month ? snapshot.sessions : [];
  return {
    sessions: filters.status ? sessions.filter(s => s.status === filters.status) : sessions,
    loading: request.month !== month || request.loading,
    error: request.month === month ? request.error : null,
    replaceSession: (updated:Session) => {
      ++generation.current;
      setSnapshot(current=>current&&current.month===month?{...current,sessions:current.sessions.map(s=>s.id===updated.id?updated:s)}:current);
      setRequest({month,loading:false,error:null});
    },
    refetch: fetchSessions,
  };
}
