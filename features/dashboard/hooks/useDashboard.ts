import { useState, useEffect, useCallback } from 'react';
import { getSessions, getStudios } from '@/lib/api-service';
import { jakartaMonth } from '@/lib/time';
import type { Session, Studio } from '../types';

/**
 * Sesi terbuka untuk dashboard. Sesi induk yang sedang dibackup
 * disembunyikan (PRD 7.3); yang tampil adalah sesi backup.
 */
function visibleOpenSessions(all: Session[]): Session[] {
  const covered = new Set(
    all
      .filter((s) => s.coverOf && s.status === 'berjalan')
      .map((s) => s.coverOf as string),
  );
  return all.filter((s) => !(s.coverOf === null && covered.has(s.id)));
}

export function useDashboard() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [monthSessions, setMonthSessions] = useState<Session[]>([]);
  const [studios, setStudios] = useState<Studio[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const month = jakartaMonth();
      const [openRes, studiosRes, monthRes] = await Promise.all([
        getSessions('open'),
        getStudios(true),
        getSessions('all', month),
      ]);
      if (openRes.ok) {
        setSessions(visibleOpenSessions(openRes.sessions as Session[]));
        setError(null);
      } else {
        setError(openRes.err);
      }
      if (studiosRes.ok) setStudios(studiosRes.studios as Studio[]);
      if (monthRes.ok) setMonthSessions(monthRes.sessions as Session[]);
      setLastUpdated(Date.now());
    } catch {
      setError('Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 10000);
    return () => clearInterval(interval);
  }, [fetchData]);

  return { sessions, monthSessions, studios, loading, error, lastUpdated, refetch: fetchData };
}
