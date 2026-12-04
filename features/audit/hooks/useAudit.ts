import { useState, useEffect, useCallback } from 'react';
import { getAuditLog } from '@/lib/api-service';
import type { AuditEntry, AuditFilters } from '../types';

export function useAudit(filters: AuditFilters = {}) {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: any = { limit: filters.limit || 100 };
      if (filters.entityType && filters.entityId) {
        params.entityType = filters.entityType;
        params.entityId = filters.entityId;
      }
      const res = await getAuditLog(params);
      if (res.ok) {
        setLogs(res.entries);
      } else {
        setError(res.err);
      }
    } catch {
      setError('Gagal memuat audit log.');
    } finally {
      setLoading(false);
    }
  }, [filters.entityType, filters.entityId, filters.limit]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  return { logs, loading, error, refetch: fetchLogs };
}
