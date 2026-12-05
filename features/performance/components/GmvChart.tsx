"use client";

import { useMemo } from 'react';
import { BarChart2 } from 'lucide-react';
import {TrendChart} from '@/components/StableCharts';
import type { Session } from '../types';

interface GmvChartProps {
  sessions: Session[];
}

export function GmvChart({ sessions }: GmvChartProps) {
  const { data, hasData } = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const s of sessions) {
      byDate.set(s.date, (byDate.get(s.date) || 0) + (s.gmv || 0));
    }
    const dates = [...byDate.keys()].sort();
    const chartData = dates.map((d) => ({
      date: d,
      gmv: byDate.get(d) || 0,
    }));
    const hasValue = chartData.some((item) => item.gmv > 0);

    return {
      data: chartData,
      hasData: dates.length > 0 && hasValue,
    };
  }, [sessions]);

  if (!hasData) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-center" role="status">
        <BarChart2 className="h-8 w-8 text-muted-foreground/50" aria-hidden="true" />
        <p className="mt-2 text-sm text-muted-foreground">
          Belum ada GMV tercatat untuk bulan ini.
        </p>
      </div>
    );
  }

  return (
    <TrendChart points={data.map(d=>({label:d.date.slice(5),detail:d.date,value:d.gmv}))} format={v=>"Rp "+v.toLocaleString("id-ID")}/>
  );
}
