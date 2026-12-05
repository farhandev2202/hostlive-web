'use client';

import {buildStudioPlan} from '@/lib/studio-config';
import {campaignActive} from '@/lib/campaign';
import { Badge } from '@/components/ui/badge';
import { fmtDuration, hhmm, jakartaDate, jakartaMinutes } from '@/lib/time';
import type { Session, Studio } from '../types';
import { cn } from '@/lib/utils';

interface StudioStatusProps {
  studios: Studio[];
  sessions: Session[];
  loading?: boolean;
}

export function StudioStatus({ studios, sessions, loading = false }: StudioStatusProps) {
  if (loading) return <div className="space-y-3" role="status" aria-label="Memuat status studio">{[0, 1, 2].map(i => <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />)}</div>;
  const activeStudios = studios.filter(s => s.active);
  if (!activeStudios.length) return <p className="py-3 text-sm text-muted-foreground">Belum ada studio aktif.</p>;
  const now = jakartaMinutes();
  const date = jakartaDate();
  return (
    <div className="divide-y divide-border">
      {activeStudios.map(studio => {
        const live = sessions.find(s => s.studioId === studio.id && s.status === 'berjalan');
        const plan=buildStudioPlan({...studio,allowedHostIds:studio.allowedHostIds??null},date),slot=plan.find(s=>s.start<=now&&now<s.end);
        const start=slot?.start??plan[0]?.start??studio.openHour*60,end=slot?.end??plan.at(-1)?.end??studio.closeHour*60;
        const isOpen=!!slot;
        const state = live ? 'LIVE' : isOpen ? 'Tersedia' : 'Tutup';
        return <div key={studio.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', live ? 'bg-signal animate-live-pulse' : isOpen ? 'bg-success' : 'bg-muted-foreground')} />
              <strong className="break-words text-sm font-medium">{studio.name}</strong>{campaignActive(studio.campaigns??[])&&<Badge variant="outline">Campaign</Badge>}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{live ? live.hostName + ' · ' + fmtDuration(Math.max(0, Date.now() - live.startedAt)) : hhmm(start) + ' – ' + hhmm(end) + ' WIB'}</p>
            {live?.coverOf && <p className="mt-1 text-xs text-info">Backup untuk {live.coversHostName || 'host utama'}</p>}
          </div>
          <Badge variant={live ? 'danger' : isOpen ? 'success' : 'secondary'}>{state}</Badge>
        </div>;
      })}
    </div>
  );
}
