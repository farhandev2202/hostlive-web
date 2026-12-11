"use client";
import { fmtActualSessionTime } from '@/lib/time';
import {buildStudioPlan} from '@/lib/studio-config';
import {occupiedSlotEnd} from '@/lib/studio-adaptive';

import {
  CalendarClock,
  Shuffle,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { fmtDate, hhmm } from '@/lib/time';
import type { Session, Studio } from '../types';

interface DashboardAnalyticsProps {
  todaySessions: Session[];
  today: string;
  studios: Studio[];
}

export function DashboardAnalytics({ todaySessions, today, studios }: DashboardAnalyticsProps) {

  const todayBackups = todaySessions.filter(s => s.coverOf);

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
            <CardDescription>{fmtDate(today)} - Jam operasional masing-masing studio</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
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
              const studioSessionsToday = todaySessions.filter(
                (s) => s.studioId === studio.id && s.date === today && !s.coverOf,
              );
              const hours: number[] = [];
              const step=studioSessionsToday.some(s=>s.slotStart%60||s.slotEnd%60)||studio.config?.duration===30||studio.config?.duration===90||studio.config?.assignments.some(a=>a.start%60||a.end%60)?30:60;
              const plan=buildStudioPlan({...studio,allowedHostIds:studio.allowedHostIds??null},today);for(const slot of [...plan,...studioSessionsToday.map(s=>({start:s.slotStart,end:occupiedSlotEnd(s)}))])for(let h=Math.floor(slot.start/step)*step;h<slot.end;h+=step)if(!hours.includes(h))hours.push(h);hours.sort((a,b)=>a-b);
              return (
                <div key={studio.id}>
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{studio.name}</span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                      {hours.filter(slot => studioSessionsToday.some(s => s.slotStart < slot + step && occupiedSlotEnd(s) > slot)).length} / {hours.length} blok {step}m terisi
                    </span>
                  </div>
                  <div className="command-slot-grid">
                    {hours.map((slotStart) => {
                      const match = studioSessionsToday.find((s) => s.slotStart < slotStart + step && occupiedSlotEnd(s) > slotStart);
                      const label = hhmm(slotStart);
                      const live = match?.status === 'berjalan';
                      return (
                        <div
                          key={slotStart}
                          title={match ? `${label} — ${match.hostName} (${match.status})` : `${label} — kosong`}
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
                      {b.studioName} · {fmtActualSessionTime(b)}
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
  );
}
