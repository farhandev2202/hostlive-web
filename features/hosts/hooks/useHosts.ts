import { useState, useEffect, useCallback } from 'react';
import { getHosts } from '@/lib/api-service';
import type { Host } from '../types';

export function useHosts() {
  const [hosts, setHosts] = useState<Host[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHosts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getHosts();
      if (res.ok) {
        setHosts(res.hosts);
      } else {
        setError(res.err);
      }
    } catch {
      setError('Gagal memuat data host.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHosts();
  }, [fetchHosts]);

  return { hosts, loading, error, refetch: fetchHosts };
}
