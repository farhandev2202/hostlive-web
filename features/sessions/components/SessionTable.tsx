"use client";

import Link from 'next/link';
import { hhmm } from '@/lib/time';
import { Edit3 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Session } from '../types';

interface SessionTableProps {
  sessions: Session[];
  loading?: boolean;
  showCheckbox?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onSelectAll?: (checked: boolean) => void;
  onEdit?: (session: Session) => void;
}

function formatCurrency(amount: number | null): string {
  if (amount === null || amount === undefined) return '-';
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

export function SessionTable({
  sessions,
  loading = false,
  showCheckbox = false,
  selectedIds,
  onToggleSelect,
  onSelectAll,
  onEdit,
}: SessionTableProps) {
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
        Tidak ada sesi.
      </div>
    );
  }

  return (
    <>
      {/* Mobile & Tablet Card Grid (< lg) */}
      <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:gap-3 sm:divide-y-0 sm:p-4 lg:hidden">
        {sessions.map((s) => {
          const canCheck = showCheckbox && s.status === 'selesai' && !s.coverOf && !s.verified;
          return (
            <div key={s.id} className="space-y-2.5 px-4 py-3.5 sm:rounded-lg sm:border sm:border-border sm:p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  {canCheck && (
                    <label className="-m-2 mt-0 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-muted">
                      <input
                        id={`m-select-${s.id}`}
                        name="sessionIds"
                        type="checkbox"
                        aria-label={`Pilih sesi ${s.hostName}`}
                        checked={selectedIds?.has(s.id) || false}
                        onChange={() => onToggleSelect?.(s.id)}
                        className="h-4 w-4 rounded border-input text-primary focus:ring-ring"
                      />
                    </label>
                  )}
                  <div>
                    <Link className="font-semibold text-foreground hover:underline" href={"/dashboard/hosts/"+encodeURIComponent(s.hostId)}>{s.hostName}</Link>
                    {s.coverOf && (
                      <div className="text-xs text-muted-foreground">backup {s.coversHostName}</div>
                    )}
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {s.studioName} · <span className="font-mono">{s.date}</span> ({hhmm(s.slotStart)}–{hhmm(s.slotEnd)})
                    </div>
                  </div>
                </div>
                {s.status === 'selesai' && !s.coverOf && onEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onEdit(s)}
                    aria-label={`Koreksi hasil sesi ${s.hostName}`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant={
                      s.status === 'berjalan'
                        ? 'success'
                        : s.status === 'menunggu_hasil'
                        ? 'warning'
                        : 'secondary'
                    }
                  >
                    {s.status === 'berjalan' ? 'Berjalan' : s.status === 'menunggu_hasil' ? 'Menunggu' : 'Selesai'}
                  </Badge>
                  {s.verified ? (
                    <Badge variant="success">Terverifikasi</Badge>
                  ) : (
                    <Badge variant="secondary">{s.coverOf || s.status!=="selesai" ? "-" : "Belum"}</Badge>
                  )}
                </div>
                <span className="font-mono text-sm font-semibold text-foreground">
                  {formatCurrency(s.gmv)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Table (lg+) */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full text-left text-sm">
          <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
            <tr>
              {showCheckbox && (
                <th className="w-10 px-2 py-3 xl:px-4">
                  <label className="-m-1.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg hover:bg-muted">
                    <input
                      id="select-all-sessions"
                      name="selectAll"
                      type="checkbox"
                      aria-label="Pilih semua sesi"
                      checked={sessions.some(s=>s.status==="selesai"&&!s.coverOf&&!s.verified) && sessions.filter(s=>s.status==="selesai"&&!s.coverOf&&!s.verified).every(s=>selectedIds?.has(s.id))}
                      disabled={!sessions.some(s=>s.status==="selesai"&&!s.coverOf&&!s.verified)}
                      onChange={(e) => onSelectAll?.(e.target.checked)}
                      className="h-4 w-4 rounded border-input text-primary focus:ring-ring"
                    />
                  </label>
                </th>
              )}
              <th className="px-3 py-3 xl:px-6">Tanggal</th>
              <th className="px-3 py-3 xl:px-6">Host</th>
              <th className="px-3 py-3 xl:px-6">Studio</th>
              <th className="px-3 py-3 xl:px-6">Slot</th>
              <th className="px-3 py-3 xl:px-6">Status</th>
              <th className="px-3 py-3 text-right xl:px-6">GMV</th>
              <th className="hidden px-3 py-3 xl:table-cell xl:px-6">Verifikasi</th>
              <th className="px-3 py-3 text-right xl:px-6">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sessions.map((s) => (
              <tr key={s.id} className="transition-colors hover:bg-muted/30">
                {showCheckbox && (
                  <td className="px-2 py-3.5 xl:px-4">
                    {s.status === 'selesai' && !s.coverOf && !s.verified && (
                      <label className="-m-1.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg hover:bg-muted">
                        <input
                          id={`d-select-${s.id}`}
                          name="sessionIds"
                          type="checkbox"
                          aria-label={`Pilih sesi ${s.hostName}`}
                          checked={selectedIds?.has(s.id) || false}
                          onChange={() => onToggleSelect?.(s.id)}
                          className="h-4 w-4 rounded border-input text-primary focus:ring-ring"
                        />
                      </label>
                    )}
                  </td>
                )}
                <td className="whitespace-nowrap px-3 py-3.5 font-mono text-muted-foreground xl:px-6">{s.date}</td>
                <td className="px-3 py-3.5 xl:px-6">
                  <Link className="font-medium text-foreground hover:underline" href={"/dashboard/hosts/"+encodeURIComponent(s.hostId)}>{s.hostName}</Link>
                  {s.coverOf && (
                    <div className="text-xs text-muted-foreground">
                      backup {s.coversHostName}
                    </div>
                  )}
                </td>
                <td className="px-3 py-3.5 text-muted-foreground xl:px-6"><Link className="hover:underline" href={"/dashboard/studios/"+encodeURIComponent(s.studioId)}>{s.studioName}</Link></td>
                <td className="whitespace-nowrap px-3 py-3.5 font-mono text-muted-foreground xl:px-6">
                  {hhmm(s.slotStart)} - {hhmm(s.slotEnd)}
                </td>
                <td className="px-3 py-3.5 xl:px-6">
                  <div className="flex flex-col items-start gap-1">
                    <Badge
                      variant={
                        s.status === 'berjalan'
                          ? 'success'
                          : s.status === 'menunggu_hasil'
                          ? 'warning'
                          : 'secondary'
                      }
                    >
                      {s.status === 'berjalan' ? 'Berjalan' : s.status === 'menunggu_hasil' ? 'Menunggu' : 'Selesai'}
                    </Badge>
                    {/* Di < 1280 kolom Verifikasi disembunyikan, statusnya tampil di sini */}
                    <span className="xl:hidden">
                      {s.verified ? (
                        <Badge variant="success">Terverifikasi</Badge>
                      ) : (
                        <Badge variant="secondary">{s.coverOf || s.status!=="selesai" ? "-" : "Belum"}</Badge>
                      )}
                    </span>
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono font-medium text-foreground xl:px-6">
                  {formatCurrency(s.gmv)}
                </td>
                <td className="hidden px-3 py-3.5 xl:table-cell xl:px-6">
                  {s.verified ? (
                    <Badge variant="success">Terverifikasi</Badge>
                  ) : (
                    <Badge variant="secondary">{s.coverOf || s.status!=="selesai" ? "-" : "Belum"}</Badge>
                  )}
                </td>
                <td className="px-3 py-3.5 text-right xl:px-6">
                  {s.status === 'selesai' && !s.coverOf && onEdit && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onEdit(s)}
                      title="Koreksi hasil"
                      aria-label={`Koreksi hasil sesi ${s.hostName}`}
                    >
                      <Edit3 className="h-4 w-4" />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
