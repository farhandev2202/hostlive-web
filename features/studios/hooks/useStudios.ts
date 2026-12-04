import { useState, useEffect, useCallback } from 'react';
import { getStudios } from '@/lib/api-service';
import type { Studio } from '../types';

export function useStudios() {
  const [studios, setStudios] = useState<Studio[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStudios = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getStudios(true);
      if (res.ok) {
        setStudios(res.studios);
      } else {
        setError(res.err);
      }
    } catch {
      setError('Gagal memuat data studio.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStudios();
  }, [fetchStudios]);

  return { studios, loading, error, refetch: fetchStudios };
}
