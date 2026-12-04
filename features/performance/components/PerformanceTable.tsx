"use client";

import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { fmtDuration } from '@/lib/time';
import { Button } from '@/components/ui/button';
import type { Session } from '../types';

interface PerformanceTableProps {
  sessions: Session[];
  loading?: boolean;
}

function formatCurrency(amount: number | null): string {
  if (amount === null || amount === undefined) return 'Rp 0';
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

function formatWibClock(ts: number | null | undefined): string {
  if (!ts) return '--:--';
  const d = new Date(ts + 7 * 3600000);
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function PerformanceTable({ sessions, loading = false }: PerformanceTableProps) {
  if (loading) {
    return <div className="px-6 py-8 text-center text-sm text-muted-foreground">Memuat data...</div>;
  }

  if (sessions.length === 0) {
    return <div className="px-6 py-8 text-center text-sm text-muted-foreground">Belum ada sesi selesai di bulan ini.</div>;
  }

  const handleCopy = async (s: Session) => {
    const waktu = s.startedAt
      ? `${formatWibClock(s.startedAt)} - ${formatWibClock(s.endedAt)} WIB`
      : '-';
    const durasi = s.startedAt && s.endedAt ? fmtDuration(s.endedAt - s.startedAt) : '-';
    const text = [
      `Laporan Live Hostlive`,
      `Tanggal: ${s.date}`,
      `Studio: ${s.studioName || '-'}`,
      `Waktu: ${waktu} (${durasi})`,
      `Viewers: ${(s.viewers || 0).toLocaleString('id-ID')}`,
      `GMV: ${formatCurrency(s.gmv)}`,
      `Closing: ${s.closings || 0}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      toast.success('Ringkasan sesi disalin ke clipboard');
    } catch {
      toast.error('Gagal menyalin ringkasan');
    }
  };

  return (
    <>
      {/* Mobile Card View */}
      <div className="divide-y divide-border lg:hidden">
        {sessions.map((s) => {
          const durationText =
            s.startedAt && s.endedAt ? fmtDuration(Math.max(0, s.endedAt - s.startedAt)) : '-';
          return (
            <div key={s.id} className="space-y-2 px-4 py-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-foreground">
                    <span className="font-mono">{s.date}</span> · {s.studioName || '-'}
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-muted-foreground">
                    {s.startedAt ? `${formatWibClock(s.startedAt)} – ${formatWibClock(s.endedAt)} WIB` : '-'} ({durationText})
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleCopy(s)}
                  aria-label={`Salin ringkasan sesi ${s.date}`}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  Viewers: <strong className="font-mono text-foreground">{s.viewers || 0}</strong> · Closing:{' '}
                  <strong className="font-mono text-foreground">{s.closings || 0}</strong>
                </span>
                <span className="font-mono text-sm font-semibold text-foreground">
                  {formatCurrency(s.gmv)}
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
              <th className="px-6 py-3">Tanggal</th>
              <th className="px-6 py-3">Studio</th>
              <th className="px-6 py-3">Mulai – Berhenti</th>
              <th className="px-6 py-3">Durasi</th>
              <th className="px-6 py-3 text-right">Viewers</th>
              <th className="px-6 py-3 text-right">GMV</th>
              <th className="px-6 py-3 text-right">Closing</th>
              <th className="px-6 py-3 text-right">Salin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sessions.map((s) => {
              const durationText =
                s.startedAt && s.endedAt ? fmtDuration(Math.max(0, s.endedAt - s.startedAt)) : '-';
              return (
                <tr key={s.id} className="transition-colors hover:bg-muted/30">
                  <td className="whitespace-nowrap px-6 py-3.5 font-mono font-medium text-foreground">{s.date}</td>
                  <td className="px-6 py-3.5 text-muted-foreground">{s.studioName || '-'}</td>
                  <td className="whitespace-nowrap px-6 py-3.5 font-mono text-xs text-muted-foreground">
                    {s.startedAt ? `${formatWibClock(s.startedAt)} – ${formatWibClock(s.endedAt)} WIB` : '-'}
                  </td>
                  <td className="whitespace-nowrap px-6 py-3.5 font-mono text-xs text-muted-foreground">
                    {durationText}
                  </td>
                  <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono text-muted-foreground">{s.viewers || 0}</td>
                  <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono font-medium text-foreground">{formatCurrency(s.gmv)}</td>
                  <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono text-muted-foreground">{s.closings || 0}</td>
                  <td className="px-6 py-3.5 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleCopy(s)}
                      title="Salin ringkasan sesi"
                      aria-label={`Salin ringkasan sesi ${s.date}`}
                    >
                      <Copy className="h-4 w-4" />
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
