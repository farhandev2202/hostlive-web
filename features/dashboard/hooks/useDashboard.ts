import { useState, useEffect, useCallback, useRef } from 'react';
import {useAuth} from '@/components/providers/AuthProvider';
import type {OrderSummary} from '@/lib/order-summary';
import { getSessions, getStudios, fetchApi } from '@/lib/api-service';
import { jakartaDate, jakartaMonth } from '@/lib/time';
import type { Session, Studio } from '../types';
import type { DashboardOverview } from '../overview';

function visibleOpenSessions(all: Session[]): Session[] {
  const covered = new Set(all.filter(s => s.coverOf && s.status === 'berjalan').map(s => s.coverOf));
  return all.filter(s => !(!s.coverOf && covered.has(s.id)));
}

type Snapshot = {
  month: string; today: string; sessions: Session[]; monthSessions: Session[];
  todaySessions: Session[]; studios: Studio[]; unmatchedOrders: number | null;
  sales:OrderSummary|null;
  overview: DashboardOverview | null;
  lastUpdated: number;
};

export function useDashboard(month: string) {
  const {user}=useAuth();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const generation = useRef(0);
  const busy = useRef(false);

  const refetch = useCallback(async () => {
    if (!user?.id || busy.current) return;
    busy.current = true;
    const id = ++generation.current;
    setRefreshing(true);
    const today = jakartaDate();
    const currentMonth = jakartaMonth();
    try {
      const selected = getSessions('all', month);
      const [open, studios, period, current, attention] = await Promise.all([
        getSessions('open'), getStudios(true), selected,
        month === currentMonth ? selected : getSessions('all', currentMonth),
        fetchApi<{ unmatchedOrders: number;sales:OrderSummary;overview:DashboardOverview }>('/api/admin/dashboard?month=' + encodeURIComponent(month)),
      ]);
      if (id !== generation.current) return;
      if (!open.ok || !studios.ok || !period.ok || !current.ok) {
        setError('Sebagian data operasional gagal dimuat. Muat ulang untuk mencoba lagi.');
        return;
      }
      setSnapshot({
        month, today, sessions: visibleOpenSessions(open.sessions as Session[]),
        monthSessions: period.sessions as Session[],
        todaySessions: (current.sessions as Session[]).filter(s => s.date === today),
        studios: studios.studios as Studio[],
        unmatchedOrders: attention.ok ? attention.unmatchedOrders : null,
        sales:attention.ok?attention.sales:null,
        overview: attention.ok ? attention.overview ?? null : null,
        lastUpdated: Date.now(),
      });
      setError(attention.ok ? null : 'Jumlah order luar jam belum tersedia.');
    } catch {
      if (id === generation.current) setError('Gagal memuat data dashboard.');
    } finally {
      if (id === generation.current) { busy.current = false; setRefreshing(false); }
    }
  }, [month,user?.id]);

  useEffect(() => {
    setError(null);
    void refetch();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void refetch(); }, 10000);
    const onVisible = () => { if (document.visibilityState === 'visible') void refetch(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      ++generation.current; busy.current = false;
      clearInterval(timer); document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refetch]);

  const data = snapshot?.month === month ? snapshot : null;
  return {
    sessions: data?.sessions ?? [], monthSessions: data?.monthSessions ?? [],
    todaySessions: data?.todaySessions ?? [], today: data?.today ?? jakartaDate(),
    sales:data?.sales??null,
    overview: data?.overview ?? null,
    studios: data?.studios ?? [], unmatchedOrders: data?.unmatchedOrders ?? null,
    loading: !data, error, refreshing, lastUpdated: data?.lastUpdated ?? null, refetch,
  };
}
