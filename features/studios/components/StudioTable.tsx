"use client";

import { Edit3 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Studio } from '../types';

interface StudioTableProps {
  studios: Studio[];
  loading?: boolean;
  onEdit?: (studio: Studio) => void;
}

export function StudioTable({ studios, loading = false, onEdit }: StudioTableProps) {
  if (loading) {
    return (
      <div className="px-6 py-8 text-center text-sm text-muted-foreground" role="status">
        Memuat data...
      </div>
    );
  }

  if (studios.length === 0) {
    return (
      <div className="px-6 py-8 text-center text-sm text-muted-foreground" role="status">
        Belum ada studio.
      </div>
    );
  }

  return (
    <>
      {/* Mobile Card View */}
      <div className="divide-y divide-border lg:hidden">
        {studios.map((s) => (
          <div key={s.id} className="space-y-2.5 px-4 py-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold text-foreground">
                  #{s.sortOrder} {s.name}
                </div>
                <div className="mt-0.5 font-mono text-xs text-muted-foreground">
                  Operasional: {s.openHour}:00 – {s.closeHour}:00
                </div>
              </div>
              {onEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onEdit(s)}
                  aria-label={`Edit studio ${s.name}`}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {s.active ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Nonaktif</Badge>}
              {s.dates24h.length > 0 && <Badge variant="secondary">{s.dates24h.length} tgl 24j</Badge>}
              <span className="text-muted-foreground">
                {s.allowedHostIds === null ? 'Semua host' : `${s.allowedHostIds.length} host diizinkan`}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Tablet / Desktop Table */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full text-left text-sm">
          <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-6 py-3">Urut</th>
              <th className="px-6 py-3">Nama</th>
              <th className="px-6 py-3">Jam Operasional</th>
              <th className="px-6 py-3">24 Jam</th>
              <th className="px-6 py-3">Host Diizinkan</th>
              <th className="px-6 py-3">Status</th>
              <th className="px-6 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {studios.map((s) => (
              <tr key={s.id} className="transition-colors hover:bg-muted/30">
                <td className="px-6 py-3.5 font-mono text-muted-foreground">{s.sortOrder}</td>
                <td className="px-6 py-3.5 font-medium text-foreground">{s.name}</td>
                <td className="px-6 py-3.5 font-mono text-muted-foreground">
                  {s.openHour}:00 - {s.closeHour}:00
                </td>
                <td className="px-6 py-3.5">
                  {s.dates24h.length > 0 ? (
                    <Badge variant="secondary">{s.dates24h.length} tanggal</Badge>
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </td>
                <td className="px-6 py-3.5 text-muted-foreground">
                  {s.allowedHostIds === null ? 'Semua host' : `${s.allowedHostIds.length} host`}
                </td>
                <td className="px-6 py-3.5">
                  {s.active ? (
                    <Badge variant="success">Aktif</Badge>
                  ) : (
                    <Badge variant="secondary">Nonaktif</Badge>
                  )}
                </td>
                <td className="px-6 py-3.5 text-right">
                  {onEdit && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onEdit(s)}
                      title="Edit studio"
                      aria-label={`Edit studio ${s.name}`}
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
