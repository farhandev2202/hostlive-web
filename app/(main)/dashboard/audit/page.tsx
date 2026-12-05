"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Home, ChevronRight, Search, AlertCircle, RefreshCw } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useRouter } from 'next/navigation';
import { useAudit } from '@/features/audit/hooks/useAudit';
import { AuditTable } from '@/features/audit/components/AuditTable';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pagination, usePagination } from '@/components/ui/pagination';

export default function AuditPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [filterEntityType, setFilterEntityType] = useState('');
  const [filterEntityId, setFilterEntityId] = useState('');
  const [limit, setLimit] = useState(100);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [appliedFilters, setAppliedFilters] = useState({ entityType: '', entityId: '', limit: 100 });

  const { logs, loading, error, refetch } = useAudit(appliedFilters);
  const auditPager = usePagination(logs, 10);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
      return;
    }
    if (user && (user.role !== 'admin' && user.role !== 'owner')) {
      router.push('/host');
      return;
    }
  }, [user, authLoading, router]);

  const handleFilter = () => {
    setAppliedFilters({
      entityType: filterEntityType,
      entityId: filterEntityId,
      limit,
    });
  };

  const toggleExpand = (id: number) => {
    setExpandedId(expandedId === id ? null : id);
  };

  return (
    <div className="admin-page-stack space-y-6">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          <Link href="/dashboard" aria-label="Dashboard" className="-m-1 rounded p-1 hover:text-foreground">
            <Home className="h-3.5 w-3.5" />
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-medium text-foreground">Audit Log</span>
        </div>
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Audit Log</h1>
        <p className="text-sm text-muted-foreground">Riwayat perubahan data sesi, studio, dan target oleh pengelola.</p>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => refetch()}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Muat Ulang
          </Button>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Filter Audit</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-1.5">
              <label htmlFor="a-type" className="text-sm font-medium text-foreground">Tipe Entitas</label>
              <select
                id="a-type"
                value={filterEntityType}
                onChange={(e) => setFilterEntityType(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">Semua</option>
                <option value="session">Sesi</option>
                <option value="studio">Studio</option>
                <option value="host">Host</option>
                <option value="target">Target</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="a-id" className="text-sm font-medium text-foreground">Entity ID</label>
              <Input
                id="a-id"
                type="text"
                value={filterEntityId}
                onChange={(e) => setFilterEntityId(e.target.value)}
                placeholder="ID spesifik (opsional)"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="a-limit" className="text-sm font-medium text-foreground">Limit</label>
              <select
                id="a-limit"
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={200}>200</option>
              </select>
            </div>

            <div className="flex items-end">
              <Button type="button" onClick={handleFilter} className="w-full">
                <Search className="mr-2 h-4 w-4" />
                Terapkan
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <AuditTable
              logs={auditPager.pagedItems}
              loading={loading}
              expandedId={expandedId}
              onToggleExpand={toggleExpand}
            />
          </div>
          {!loading && (
            <Pagination
              page={auditPager.page}
              pageSize={auditPager.pageSize}
              totalItems={auditPager.totalItems}
              totalPages={auditPager.totalPages}
              onPageChange={auditPager.setPage}
              onPageSizeChange={auditPager.setPageSize}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
