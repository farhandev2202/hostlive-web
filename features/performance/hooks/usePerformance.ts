import { useState, useEffect, useCallback } from 'react';
import { getSessions, getTargets } from '@/lib/api-service';
import type { Session, Target } from '../types';

export function usePerformance(currentMonth: string, userId: string) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [target, setTarget] = useState<Target | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sessionsRes, targetsRes] = await Promise.all([
        getSessions('own'),
        getTargets(currentMonth),
      ]);

      if (sessionsRes.ok) {
        const monthlySessions = (sessionsRes.sessions as Session[]).filter(
          (s) => s.status === 'selesai' && s.date.startsWith(currentMonth),
        );
        setSessions(monthlySessions);
      } else {
        setError(sessionsRes.err);
      }

      if (targetsRes.ok) {
        const userTarget = (targetsRes.targets as Target[]).find((t) => t.hostId === userId);
        setTarget(userTarget || null);
      } else {
        setError(targetsRes.err);
      }
    } catch {
      setError('Gagal memuat data performa.');
    } finally {
      setLoading(false);
    }
  }, [currentMonth, userId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return { sessions, target, loading, error, refetch: fetchData };
}
