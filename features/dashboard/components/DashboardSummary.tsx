"use client";

import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { Session } from '../types';
import { HANGING_THRESHOLD_MS } from '../types';

interface DashboardSummaryProps {
  sessions: Session[];
}

export function DashboardSummary({ sessions }: DashboardSummaryProps) {
  const runningCount = sessions.filter((s) => s.status === 'berjalan').length;
  const pendingCount = sessions.filter((s) => s.status === 'menunggu_hasil').length;
  const hangingCount = sessions.filter(
    (s) =>
      (s.status === 'berjalan' && Date.now() - s.startedAt > HANGING_THRESHOLD_MS) ||
      (s.status === 'menunggu_hasil' && s.endedAt !== null && Date.now() - s.endedAt > 60 * 60 * 1000),
  ).length;

  const items = [
    {
      key: 'running',
      label: 'Live',
      value: runningCount,
      dot: 'bg-signal',
      pulse: runningCount > 0,
      valueClass: runningCount > 0 ? 'text-signal' : 'text-foreground',
    },
    {
      key: 'pending',
      label: 'Menunggu',
      value: pendingCount,
      dot: 'bg-warning',
      pulse: false,
      valueClass: 'text-foreground',
    },
    {
      key: 'hanging',
      label: 'Menggantung',
      value: hangingCount,
      dot: 'bg-destructive',
      pulse: false,
      valueClass: hangingCount > 0 ? 'text-destructive' : 'text-foreground',
    },
  ];

  return (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-3 divide-x divide-border">
        {items.map((item) => (
          <div key={item.key} className="px-4 py-3 sm:px-5">
            <div className="flex items-center gap-1.5">
              <span className="relative flex h-1.5 w-1.5 shrink-0">
                {item.pulse && (
                  <span className={cn('absolute inline-flex h-full w-full animate-live-pulse rounded-full', item.dot)} />
                )}
                <span className={cn('relative inline-flex h-1.5 w-1.5 rounded-full', item.dot)} />
              </span>
              <span className="font-mono text-[10px] uppercase leading-[1.15] tracking-[0.08em] text-muted-foreground">
                {item.label}
              </span>
            </div>
            <div className={cn('mt-2 font-mono text-2xl font-semibold leading-none tabular-nums tracking-tight', item.valueClass)}>
              {item.value}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
