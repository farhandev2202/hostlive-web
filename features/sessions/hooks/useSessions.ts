import { useState, useEffect, useCallback } from 'react';
import { getSessions } from '@/lib/api-service';
import type { Session, SessionFilters } from '../types';

export function useSessions(filters: SessionFilters = {}) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getSessions('all', filters.month);
      if (res.ok) {
        setSessions(res.sessions);
      } else {
        setError(res.err);
      }
    } catch {
      setError('Gagal memuat data sesi.');
    } finally {
      setLoading(false);
    }
  }, [filters.month]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const filteredSessions = sessions.filter((s) => {
    if (filters.status && s.status !== filters.status) return false;
    return true;
  });

  return { sessions: filteredSessions, loading, error, refetch: fetchSessions };
}
