import { useState, useEffect, useCallback } from 'react';
import { getReports, getTargets } from '@/lib/api-service';
import type {
  DailyPoint, HostReport, Leaderboard, ProductSummary, QualitySummary, ReportInsights,
  ReportStatus, StoreSummary, StudioShare, Target, TargetSummary, WeeklyPoint,
} from '../types';

export function useReports(month: string) {
  const [reportData, setReportData] = useState<HostReport[]>([]);
  const [targets, setTargets] = useState<Target[]>([]);
  const [leaderboard, setLeaderboard] = useState<Leaderboard>({ covering: [], covered: [] });
  const [dailyTrend, setDailyTrend] = useState<DailyPoint[]>([]);
  const [studioBreakdown, setStudioBreakdown] = useState<StudioShare[]>([]);
  const [previous, setPrevious] = useState<any>(null);
  const [quality, setQuality] = useState<QualitySummary | null>(null);
  const [topProducts, setTopProducts] = useState<ProductSummary[]>([]);
  const [topStores, setTopStores] = useState<StoreSummary[]>([]);
  const [insights, setInsights] = useState<ReportInsights | null>(null);
  const [status, setStatus] = useState<ReportStatus>({ status: 'draft', note: null, finalizedBy: null, finalizedAt: null });
  const [targetSummary, setTargetSummary] = useState<TargetSummary | null>(null);
  const [weekly, setWeekly] = useState<WeeklyPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [targetsRes, reportsRes] = await Promise.all([
        getTargets(month),
        getReports(month),
      ]);
      if (targetsRes.ok) setTargets(targetsRes.targets);
      if (reportsRes.ok) {
        const perHost = reportsRes.perHost || [];
        setReportData(perHost.map((item: any) => ({
          hostId: item.host.id,
          hostName: item.host.name,
          active: item.host.active,
          sessions: item.agg.sessions,
          backupSessions: item.agg.backupSessions,
          minutes: item.agg.minutes,
          backupMinutes: item.agg.backupMinutes,
          viewers: item.agg.viewers,
          gmv: item.agg.gmv,
          commission: item.agg.commission,
          closings: item.agg.closings,
          verified: item.agg.verified,
        })));
        setLeaderboard(reportsRes.leaderboard || { covering: [], covered: [] });
        setDailyTrend(reportsRes.dailyTrend || []);
        setStudioBreakdown(reportsRes.studioBreakdown || []);
        setPrevious(reportsRes.previous || null);
        setQuality(reportsRes.quality || null);
        setTopProducts(reportsRes.topProducts || []);
        setTopStores(reportsRes.topStores || []);
        setInsights(reportsRes.insights || null);
        setStatus(reportsRes.status || { status: 'draft', note: null, finalizedBy: null, finalizedAt: null });
        setTargetSummary(reportsRes.targetSummary || null);
        setWeekly(reportsRes.weekly || []);
      }
    } catch {
      setError('Gagal memuat data laporan.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return {
    reportData, targets, leaderboard, dailyTrend, studioBreakdown, previous, quality,
    topProducts, topStores, insights, status, targetSummary, weekly,
    loading, error, refetch: fetchData,
  };
}
