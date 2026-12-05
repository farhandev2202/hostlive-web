"use client";

import {TrendChart,RankedBars,ShareChart,StackedBars} from '@/components/StableCharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { DailyPoint, HostReport, StudioShare } from '../types';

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
        <RankedBars label="GMV per host" rows={hostGmv.map(h=>({label:h.name,value:h.gmv})).sort((a,b)=>b.value-a.value)} format={rupiah}/>
      </ChartShell>

      <ChartShell title="Tren GMV Harian" subtitle="GMV sesi selesai per tanggal">
        <TrendChart points={trend.map(d=>({label:d.label,detail:d.date,value:d.gmv}))} format={rupiah}/>
      </ChartShell>

      <ChartShell title="Kontribusi GMV per Studio" subtitle="Porsi GMV tiap studio bulan ini">
        <ShareChart rows={studioBreakdown.map(d=>({label:d.name,value:d.gmv}))} format={rupiah}/>
      </ChartShell>

      <ChartShell title="Sesi Utama vs Backup per Host" subtitle="Jumlah sesi selesai per host">
        <StackedBars rows={hostSessions.map(h=>({label:h.name,series:[{label:"Sesi utama",value:h.utama,color:"var(--chart-3)"},{label:"Backup",value:h.backup,color:"var(--chart-2)"}]}))}/>
      </ChartShell>
    </div>
  );
}
