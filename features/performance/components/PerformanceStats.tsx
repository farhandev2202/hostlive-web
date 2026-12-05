"use client";

import { Video, TrendingUp, Eye, ShoppingCart, Target as TargetIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { Session, Target } from '../types';

interface PerformanceStatsProps {
  sessions: Session[];
  target: Target | null;
  currentMonth: string;
}

function formatCurrency(amount: number | null): string {
  if (amount === null || amount === undefined) return 'Rp 0';
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

function progress(value: number, target: number): number {
  if (!Number.isFinite(target) || target <= 0) return 0;
  return Math.min((value / target) * 100, 100);
}

export function PerformanceStats({ sessions, target, currentMonth }: PerformanceStatsProps) {
  const main = sessions.filter(s=>!s.coverOf);
  const totalGmv = main.reduce((sum, s) => sum + (s.gmv || 0), 0);
  const totalViewers = main.reduce((sum, s) => sum + (s.viewers || 0), 0);
  const totalClosings = main.reduce((sum, s) => sum + (s.closings || 0), 0);
  const totalSessions = main.length;

  const gmvProgress = target ? progress(totalGmv, target.targetGmv) : 0;
  const sessionsProgress = target ? progress(totalSessions, target.targetSessions) : 0;

  const metrics = [
    { label: 'Sesi Utama', value: totalSessions, icon: Video, bg: 'bg-primary/10 text-primary' },
    { label: 'Total GMV', value: formatCurrency(totalGmv), icon: TrendingUp, bg: 'bg-success/10 text-success' },
    { label: 'Total Viewers', value: totalViewers.toLocaleString('id-ID'), icon: Eye, bg: 'bg-info/10 text-info' },
    { label: 'Total Closing', value: totalClosings, icon: ShoppingCart, bg: 'bg-warning/10 text-warning' },
  ];

  return (
    <div className="space-y-6">
      {target && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <TargetIcon className="h-4 w-4 text-primary" />
              Target Bulan {currentMonth}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-muted-foreground">Target GMV</span>
                  <span className="font-semibold text-foreground">
                    {formatCurrency(totalGmv)} <span className="font-normal text-muted-foreground">/ {formatCurrency(target.targetGmv)}</span>
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-500"
                    style={{ width: `${gmvProgress}%` }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">{gmvProgress.toFixed(1)}% tercapai</p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-muted-foreground">Target Sesi</span>
                  <span className="font-semibold text-foreground">
                    {totalSessions} <span className="font-normal text-muted-foreground">/ {target.targetSessions} sesi</span>
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-success transition-all duration-500"
                    style={{ width: `${sessionsProgress}%` }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">{sessionsProgress.toFixed(1)}% tercapai</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return (
            <Card key={metric.label}>
              <CardContent className="flex items-center gap-4 p-5">
                <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${metric.bg}`}>
                  <Icon className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground">{metric.label}</p>
                  <p className="truncate text-xl font-bold text-foreground">{metric.value}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
