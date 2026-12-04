"use client";

import { useMemo } from 'react';
import {
  Trophy,
  Box,
  CalendarClock,
  Shuffle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { jakartaDate } from '@/lib/time';
import type { Session, Studio } from '../types';

interface DashboardAnalyticsProps {
  monthSessions: Session[];
  studios: Studio[];
}

function formatCurrency(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

export function DashboardAnalytics({ monthSessions, studios }: DashboardAnalyticsProps) {
  const today = jakartaDate();

  const {
    todayGmv,
    todayClosings,
    todayViewers,
    trendData,
    topHosts,
    studioStats,
    todayBackups,
  } = useMemo(() => {
    let gmv = 0;
    let closings = 0;
    let viewers = 0;

    const byDate = new Map<string, number>();
    const byHost = new Map<string, { name: string; gmv: number; sessions: number }>();
    const byStudio = new Map<string, { name: string; gmv: number; sessions: number }>();
    const backups: Session[] = [];

    for (const s of monthSessions) {
      if (s.date === today && s.coverOf) {
        backups.push(s);
      }

      if (s.status !== 'selesai' || s.coverOf) continue;

      const sGmv = s.gmv || 0;
      const sClosings = s.closings || 0;
      const sViewers = s.viewers || 0;

      if (s.date === today) {
        gmv += sGmv;
        closings += sClosings;
        viewers += sViewers;
      }

      byDate.set(s.date, (byDate.get(s.date) || 0) + sGmv);

      const h = byHost.get(s.hostId) || { name: s.hostName, gmv: 0, sessions: 0 };
      h.gmv += sGmv;
      h.sessions += 1;
      byHost.set(s.hostId, h);

      const st = byStudio.get(s.studioId) || { name: s.studioName, gmv: 0, sessions: 0 };
      st.gmv += sGmv;
      st.sessions += 1;
      byStudio.set(s.studioId, st);
    }

    const sortedDates = [...byDate.keys()].sort().slice(-7);
    const trend = sortedDates.map((d) => ({
      date: d.slice(5), // MM-DD
      gmv: byDate.get(d) || 0,
    }));

    const hosts = [...byHost.values()].sort((a, b) => b.gmv - a.gmv).slice(0, 5);
    const studioList = [...byStudio.values()].sort((a, b) => b.gmv - a.gmv);

    return {
      todayGmv: gmv,
      todayClosings: closings,
      todayViewers: viewers,
      trendData: trend,
      topHosts: hosts,
      studioStats: studioList,
      todayBackups: backups,
    };
  }, [monthSessions, today]);

  const activeStudios = studios.filter((s) => s.active);

  return (
    <div className="space-y-6">
      {/* 1. Papan slot: elemen signature dashboard */}
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-col gap-2 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-signal" />
              Papan Slot Studio
            </CardTitle>
            <CardDescription>{today} · 06:00–22:00 WIB</CardDescription>
          </div>
          <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-signal" />Live</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-foreground/25" />Terisi</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] border border-border" />Kosong</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 pt-4">
          {activeStudios.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada studio aktif.</p>
          ) : (
            activeStudios.map((studio) => {
              const studioSessionsToday = monthSessions.filter(
                (s) => s.studioId === studio.id && s.date === today && !s.coverOf,
              );
              const hours: number[] = [];
              for (let h = 6; h < 22; h++) hours.push(h * 60);
              return (
                <div key={studio.id}>
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{studio.name}</span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                      {studioSessionsToday.length} / {hours.length} terisi
                    </span>
                  </div>
                  <div className="grid grid-cols-8 gap-1 sm:grid-cols-12 xl:grid-cols-[repeat(16,minmax(0,1fr))]">
                    {hours.map((slotStart) => {
                      const match = studioSessionsToday.find((s) => s.slotStart === slotStart);
                      const label = String(slotStart / 60).padStart(2, '0');
                      const live = match?.status === 'berjalan';
                      return (
                        <div
                          key={slotStart}
                          title={match ? `${label}:00 — ${match.hostName} (${match.status})` : `${label}:00 — kosong`}
                          className={cn(
                            'flex h-8 items-center justify-center rounded-[4px] border font-mono text-[10px] tabular-nums transition-colors',
                            live
                              ? 'border-signal/40 bg-signal/10 font-semibold text-signal'
                              : match
                              ? 'border-foreground/15 bg-muted text-foreground/70'
                              : 'border-dashed border-border/80 text-muted-foreground hover:border-foreground/25',
                          )}
                        >
                          {label}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* 2. Angka hari ini */}
      <Card className="overflow-hidden">
        <div className="grid grid-cols-3 divide-x divide-border">
          {[
            { label: 'GMV hari ini', value: formatCurrency(todayGmv) },
            { label: 'Closing', value: todayClosings.toLocaleString('id-ID') },
            { label: 'Viewers', value: todayViewers.toLocaleString('id-ID') },
          ].map((item) => (
            <div key={item.label} className="px-4 py-3.5 sm:px-5">
              <div className="truncate font-mono text-xl font-semibold tabular-nums tracking-tight text-foreground sm:text-2xl">
                {item.value}
              </div>
              <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{item.label}</div>
            </div>
          ))}
        </div>
      </Card>

      {/* 2. 7-Day GMV Trend + Top 5 Hosts */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Tren GMV 7 Hari Terakhir</CardTitle>
            <CardDescription>Total GMV harian dari seluruh sesi utama selesai.</CardDescription>
          </CardHeader>
          <CardContent>
            {trendData.length === 0 || trendData.every((d) => d.gmv === 0) ? (
              <div className="flex h-56 items-center justify-center text-sm text-muted-foreground">
                Belum ada GMV tercatat dalam 7 hari terakhir.
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="dashGmvGrad" x1="0" y1="0" x2="0" y2="1">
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
                      width={88}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--card)',
                        borderColor: 'var(--border)',
                        borderRadius: '0.5rem',
                        fontSize: '0.8125rem',
                        color: 'var(--foreground)',
                      }}
                      formatter={(value: unknown) => [formatCurrency(Number(value ?? 0)), 'GMV']}
                    />
                    <Area
                      type="monotone"
                      dataKey="gmv"
                      stroke="var(--chart-1)"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#dashGmvGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-warning" />
              Top 5 Host Bulan Ini
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {topHosts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Belum ada sesi selesai bulan ini.</p>
            ) : (
              topHosts.map((h, idx) => (
                <div
                  key={`${h.name}-${idx}`}
                  className="flex items-center justify-between rounded-lg border border-border px-3.5 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-foreground">
                      {idx + 1}. {h.name}
                    </div>
                    <div className="text-xs text-muted-foreground">{h.sessions} sesi</div>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-semibold text-foreground">
                    {formatCurrency(h.gmv)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* 3. Studio Performance + Backup Monitor */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Box className="h-4 w-4 text-primary" />
              Performa per Studio Bulan Ini
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {studioStats.length === 0 ? (
              <p className="text-sm text-muted-foreground">Belum ada data studio bulan ini.</p>
            ) : (
              studioStats.map((st) => (
                <div
                  key={st.name}
                  className="flex items-center justify-between rounded-lg border border-border px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <div className="font-medium text-foreground">{st.name}</div>
                    <div className="text-xs text-muted-foreground">{st.sessions} sesi selesai</div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-foreground">
                    {formatCurrency(st.gmv)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Shuffle className="h-4 w-4 text-info" />
              Monitor Backup Hari Ini
            </CardTitle>
            <Badge variant="secondary">{todayBackups.length} backup</Badge>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {todayBackups.length === 0 ? (
              <p className="text-sm text-muted-foreground">Tidak ada aktivitas backup hari ini.</p>
            ) : (
              todayBackups.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-lg border border-border px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <div className="font-medium text-foreground">
                      {b.hostName} <span className="font-normal text-muted-foreground">membackup</span>{' '}
                      {b.coversHostName || '-'}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {b.studioName} · {Math.floor(b.slotStart / 60)}:00–{Math.floor(b.slotEnd / 60)}:00
                    </div>
                  </div>
                  <Badge variant={b.status === 'berjalan' ? 'success' : 'secondary'}>
                    {b.status === 'berjalan' ? 'Aktif' : 'Selesai'}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>


    </div>
  );
}
