"use client";

import { useMemo } from 'react';
import { BarChart2 } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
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
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="gmvGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.35} />
              <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => `Rp ${Number(v).toLocaleString('id-ID')}`}
            width={90}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'var(--card)',
              borderColor: 'var(--border)',
              borderRadius: '0.5rem',
              fontSize: '0.8125rem',
              color: 'var(--foreground)',
            }}
            formatter={(value: unknown) => [`Rp ${Number(value ?? 0).toLocaleString('id-ID')}`, 'GMV']}
          />
          <Area
            type="monotone"
            dataKey="gmv"
            stroke="var(--chart-1)"
            strokeWidth={2}
            fillOpacity={1}
            fill="url(#gmvGradient)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
