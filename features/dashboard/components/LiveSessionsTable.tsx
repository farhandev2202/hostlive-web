"use client";

import { XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { jakartaDate, jakartaMinutes } from '@/lib/time';
import type { Session } from '../types';
import { HANGING_THRESHOLD_MS } from '../types';

interface LiveSessionsTableProps {
  sessions: Session[];
  loading?: boolean;
  onResolve: (session: Session) => void;
}

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

function formatDuration(from: number): string {
  const ms = Math.max(0, Date.now() - from);
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  return hours > 0 ? `${hours}j ${minutes}m` : `${minutes}m`;
}

function formatTime(ts: number): string {
  const d = new Date(ts + WIB_OFFSET_MS);
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function LiveSessionsTable({ sessions, loading = false, onResolve }: LiveSessionsTableProps) {
  if (loading) {
    return (
      <div className="px-6 py-8 text-center text-sm text-muted-foreground" role="status">
        Memuat data...
      </div>
    );
  }

  if (sessions.length === 0) {
    return (
      <div className="px-6 py-8 text-center text-sm text-muted-foreground" role="status">
        Belum ada sesi yang sedang berjalan.
      </div>
    );
  }

  const today = jakartaDate();
  const nowMin = jakartaMinutes();

  const getRowMeta = (s: Session) => {
    const base = s.status === 'menunggu_hasil' && s.endedAt ? s.endedAt : s.startedAt;
    const isHanging =
      (s.status === 'berjalan' && Date.now() - s.startedAt > HANGING_THRESHOLD_MS) ||
      (s.status === 'menunggu_hasil' && s.endedAt !== null && Date.now() - s.endedAt > 60 * 60 * 1000);
    const overtimeMin =
      s.status === 'berjalan'
        ? s.date === today
          ? nowMin - s.slotEnd
          : s.date < today
          ? 1440 - s.slotEnd + nowMin
          : -1
        : -1;
    const isOvertime = overtimeMin >= 0;
    return { base, isHanging, overtimeMin, isOvertime };
  };

  return (
    <>
      {/* Mobile Card View */}
      <div className="divide-y divide-border lg:hidden">
        {sessions.map((s) => {
          const { base, isHanging, overtimeMin, isOvertime } = getRowMeta(s);
          return (
            <div
              key={s.id}
              className={`space-y-2.5 px-4 py-3.5 ${isHanging || isOvertime ? 'bg-destructive/5' : ''}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-foreground">{s.hostName}</div>
                  {s.coverOf && (
                    <div className="text-xs text-muted-foreground">backup {s.coversHostName}</div>
                  )}
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {s.studioName} · Slot {Math.floor(s.slotStart / 60)}:00–{Math.floor(s.slotEnd / 60)}:00
                  </div>
                </div>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => onResolve(s)}
                  aria-label={`Tutup paksa sesi ${s.hostName}`}
                >
                  <XCircle className="mr-1 h-3.5 w-3.5" />
                  Tutup
                </Button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={s.status === 'berjalan' ? 'success' : 'warning'}>
                    {s.status === 'berjalan' ? 'Berjalan' : 'Menunggu'}
                  </Badge>
                  {isOvertime && (
                    <Badge variant="destructive" className="font-mono">
                      Overtime +{overtimeMin}m
                    </Badge>
                  )}
                </div>
                <span className="font-mono text-muted-foreground">
                  Mulai {formatTime(s.startedAt)} · {formatDuration(base)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tablet / Desktop Table */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full text-left text-sm">
          <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-6 py-3">Host</th>
              <th className="px-6 py-3">Studio</th>
              <th className="px-6 py-3">Slot</th>
              <th className="px-6 py-3">Mulai</th>
              <th className="px-6 py-3">Durasi</th>
              <th className="px-6 py-3">Status</th>
              <th className="px-6 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sessions.map((s) => {
              const { base, isHanging, overtimeMin, isOvertime } = getRowMeta(s);
              return (
                <tr key={s.id} className={isHanging || isOvertime ? 'bg-destructive/5' : 'transition-colors hover:bg-muted/30'}>
                  <td className="px-6 py-3.5">
                    <div className="font-medium text-foreground">{s.hostName}</div>
                    {s.coverOf && (
                      <div className="text-xs text-muted-foreground">
                        backup {s.coversHostName}
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-3.5 text-muted-foreground">{s.studioName}</td>
                  <td className="px-6 py-3.5 font-mono text-muted-foreground">
                    {Math.floor(s.slotStart / 60)}:00 - {Math.floor(s.slotEnd / 60)}:00
                  </td>
                  <td className="px-6 py-3.5 font-mono text-muted-foreground">{formatTime(s.startedAt)}</td>
                  <td className="px-6 py-3.5 font-mono text-muted-foreground">{formatDuration(base)}</td>
                  <td className="px-6 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={s.status === 'berjalan' ? 'success' : 'warning'}>
                        {s.status === 'berjalan' ? 'Berjalan' : 'Menunggu'}
                      </Badge>
                      {isOvertime && (
                        <Badge variant="destructive" className="font-mono">
                          Overtime +{overtimeMin}m
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => onResolve(s)}
                      title="Tutup paksa sesi"
                      aria-label={`Tutup paksa sesi ${s.hostName}`}
                    >
                      <XCircle className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
