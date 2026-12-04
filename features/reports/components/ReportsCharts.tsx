"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { DailyPoint, HostReport, StudioShare } from '../types';

const PIE_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#8b5cf6', '#0ea5e9', '#ef4444'];

const compact = (value: number) =>
  new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(value || 0);

const rupiah = (value: number) => `Rp ${Number(value || 0).toLocaleString('id-ID')}`;

interface ReportsChartsProps {
  reportData: HostReport[];
  dailyTrend: DailyPoint[];
  studioBreakdown: StudioShare[];
  loading?: boolean;
}

function ChartShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        {subtitle ? <p className="text-xs text-muted-foreground">{subtitle}</p> : null}
      </CardHeader>
      <CardContent className="pt-2">{children}</CardContent>
    </Card>
  );
}

export function ReportsCharts({ reportData, dailyTrend, studioBreakdown, loading = false }: ReportsChartsProps) {
  if (loading) {
    return (
      <div className="rounded-xl border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground" role="status">
        Memuat grafik...
      </div>
    );
  }

  const hostGmv = reportData.map((h) => ({ name: h.hostName, gmv: h.gmv, commission: h.commission }));
  const hostSessions = reportData.map((h) => ({
    name: h.hostName,
    utama: h.sessions,
    backup: h.backupSessions,
  }));
  const trend = dailyTrend.map((d) => ({ ...d, label: d.date.slice(8) }));

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <ChartShell title="GMV per Host" subtitle="Semua host, diurutkan dari GMV tertinggi">
        <div style={{ height: Math.max(280, hostGmv.length * 30) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hostGmv} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
              <XAxis type="number" tickFormatter={compact} tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(value: any) => rupiah(Number(value))} />
              <Bar dataKey="gmv" name="GMV" fill="var(--chart-1)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartShell>

      <ChartShell title="Tren GMV Harian" subtitle="GMV sesi selesai per tanggal">
        <div className="h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trend} margin={{ left: 0, right: 12, top: 4, bottom: 4 }}>
              <defs>
                <linearGradient id="reportGmv" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
              <YAxis tickFormatter={compact} tick={{ fontSize: 11 }} width={52} />
              <Tooltip formatter={(value: any) => rupiah(Number(value))} labelFormatter={(label) => `Tanggal ${label}`} />
              <Area type="monotone" dataKey="gmv" name="GMV" stroke="var(--chart-1)" strokeWidth={2} fill="url(#reportGmv)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </ChartShell>

      <ChartShell title="Kontribusi GMV per Studio" subtitle="Porsi GMV tiap studio bulan ini">
        <div className="h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={studioBreakdown}
                dataKey="gmv"
                nameKey="name"
                innerRadius={60}
                outerRadius={90}
                paddingAngle={2}
              >
                {studioBreakdown.map((entry, index) => (
                  <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(value: any) => rupiah(Number(value))} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </ChartShell>

      <ChartShell title="Sesi Utama vs Backup per Host" subtitle="Jumlah sesi selesai per host">
        <div style={{ height: Math.max(280, hostSessions.length * 30) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hostSessions} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="utama" name="Sesi Utama" stackId="s" fill="var(--chart-3)" radius={[0, 0, 0, 0]} />
              <Bar dataKey="backup" name="Backup" stackId="s" fill="var(--chart-2)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartShell>
    </div>
  );
}
