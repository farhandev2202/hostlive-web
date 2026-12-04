"use client";

import { Badge } from '@/components/ui/badge';
import type { Session, Studio } from '../types';

interface StudioStatusProps {
  studios: Studio[];
  sessions: Session[];
  loading?: boolean;
}

export function StudioStatus({ studios, sessions, loading = false }: StudioStatusProps) {
  if (loading) {
    return (
      <div className="text-sm text-muted-foreground" role="status">
        Memuat…
      </div>
    );
  }

  const activeStudios = studios.filter((s) => s.active);

  if (activeStudios.length === 0) {
    return <div className="text-sm text-muted-foreground">Belum ada studio aktif.</div>;
  }

  const studioStatus = activeStudios.map((studio) => {
    const session = sessions.find(
      (s) => s.studioId === studio.id && s.status === 'berjalan',
    );
    const backup = session
      ? sessions.find((s) => s.coverOf === session.id && s.status === 'berjalan')
      : undefined;
    return { studio, session, backup };
  });

  return (
    <div className="divide-y divide-border">
      {studioStatus.map(({ studio, session, backup }) => (
        <div key={studio.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={
                  session
                    ? 'h-1.5 w-1.5 shrink-0 rounded-full bg-signal'
                    : 'h-1.5 w-1.5 shrink-0 rounded-full bg-success'
                }
              />
              <span className="truncate text-sm font-medium text-foreground">{studio.name}</span>
            </div>
            <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
              {session ? `${session.hostName} · live` : 'Siap dipakai'}
            </div>
            {backup && (
              <div className="mt-0.5 text-[11px] text-muted-foreground">backup: {backup.hostName}</div>
            )}
          </div>
          <Badge variant={session ? 'destructive' : 'success'}>
            {session ? 'Sibuk' : 'Tersedia'}
          </Badge>
        </div>
      ))}
    </div>
  );
}
