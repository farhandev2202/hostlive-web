"use client";

import Link from 'next/link';
import { Edit3, Pause, Play, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Host } from '../types';

interface HostTableProps {
  hosts: Host[];
  accountMode?: boolean;
  loading?: boolean;
  canEdit?: (host: Host) => boolean;
  canChangeStatus?: (host: Host) => boolean;
  onEdit?: (host: Host) => void;
  onToggleActive?: (host: Host) => void;
  onDelete?: (host: Host) => void;
}

export function HostTable({ hosts, accountMode = false, loading = false, onEdit, onToggleActive, onDelete, canEdit, canChangeStatus }: HostTableProps) {
  if (loading) {
    return (
      <div className="px-6 py-8 text-center text-sm text-muted-foreground" role="status">
        Memuat data...
      </div>
    );
  }

  if (hosts.length === 0) {
    return (
      <div className="px-6 py-8 text-center text-sm text-muted-foreground" role="status">
        Tidak ada akun yang sesuai.
      </div>
    );
  }

  return (
    <>
      {/* Mobile Card View */}
      <div className="divide-y divide-border lg:hidden">
        {hosts.map((h) => (
          <div key={h.id} className="space-y-3 px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary"
                  aria-hidden="true"
                >
                  {h.initials}
                </div>
                <div className="min-w-0">
                  {accountMode ? <span className="block break-words font-semibold hover:underline">{h.name}</span> : <Link href={'/dashboard/hosts/'+encodeURIComponent(h.id)} className="block break-words font-semibold hover:underline">{h.name}</Link>}
                  <div className="truncate font-mono text-xs text-muted-foreground">
                    @{h.username || '-'} {h.email ? `· ${h.email}` : ''}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <Badge variant={h.role === 'admin' ? 'default' : 'secondary'}>
                  {h.role === 'admin' ? 'Admin' : h.role === 'owner' ? 'Owner' : h.role === 'host' ? 'Host' : h.role}
                </Badge>
                {h.archived ? (
                  <Badge variant="secondary">Arsip</Badge>
                ) : h.active ? (
                  <Badge variant="success">Aktif</Badge>
                ) : (
                  <Badge variant="warning">Nonaktif</Badge>
                )}
              </div>
            </div>

            {!h.archived && (
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {onEdit && (!canEdit || canEdit(h)) && (
                  <Button type="button" variant="outline" size="sm" onClick={() => onEdit(h)}>
                    <Edit3 className="mr-1 h-3.5 w-3.5" />
                    Edit
                  </Button>
                )}
                {onToggleActive && (!canChangeStatus || canChangeStatus(h)) && (
                  <Button type="button" variant="outline" size="sm" onClick={() => onToggleActive(h)}>
                    {h.active ? <Pause className="mr-1 h-3.5 w-3.5 text-warning" /> : <Play className="mr-1 h-3.5 w-3.5 text-success" />}
                    {h.active ? 'Nonaktifkan' : 'Aktifkan'}
                  </Button>
                )}
                {onDelete && (!canChangeStatus || canChangeStatus(h)) && (
                  <Button type="button" variant="outline" size="sm" onClick={() => onDelete(h)}>
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Tablet / Desktop Table */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full text-left text-sm">
          <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-6 py-3">Host</th>
              <th className="px-6 py-3">Username</th>
              <th className="px-6 py-3">Email</th>
              <th className="px-6 py-3">Role</th>
              <th className="px-6 py-3">Status</th>
              <th className="px-6 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {hosts.map((h) => (
              <tr key={h.id} className="transition-colors hover:bg-muted/30">
                <td className="px-6 py-3.5">
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary"
                      aria-hidden="true"
                    >
                      {h.initials}
                    </div>
                    {accountMode ? <span className="font-medium text-foreground hover:underline">{h.name}</span> : <Link href={'/dashboard/hosts/'+encodeURIComponent(h.id)} className="font-medium text-foreground hover:underline">{h.name}</Link>}
                  </div>
                </td>
                <td className="px-6 py-3.5 font-mono text-muted-foreground">{h.username || '-'}</td>
                <td className="px-6 py-3.5 text-muted-foreground">{h.email || '-'}</td>
                <td className="px-6 py-3.5">
                  <Badge variant={h.role === 'admin' ? 'default' : 'secondary'}>
                    {h.role === 'admin' ? 'Admin' : h.role === 'owner' ? 'Owner' : h.role === 'host' ? 'Host' : h.role}
                  </Badge>
                </td>
                <td className="px-6 py-3.5">
                  {h.archived ? (
                    <Badge variant="secondary">Arsip</Badge>
                  ) : h.active ? (
                    <Badge variant="success">Aktif</Badge>
                  ) : (
                    <Badge variant="warning">Nonaktif</Badge>
                  )}
                </td>
                <td className="px-6 py-3.5 text-right">
                  {!h.archived && (
                    <div className="inline-flex items-center gap-1.5">
                      {onEdit && (!canEdit || canEdit(h)) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onEdit(h)}
                          title="Edit host"
                          aria-label={`Edit ${h.name}`}
                        >
                          <Edit3 className="h-4 w-4" />
                        </Button>
                      )}
                      {onToggleActive && (!canChangeStatus || canChangeStatus(h)) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onToggleActive(h)}
                          title={h.active ? 'Nonaktifkan' : 'Aktifkan'}
                          aria-label={`${h.active ? 'Nonaktifkan' : 'Aktifkan'} ${h.name}`}
                        >
                          {h.active ? <Pause className="h-4 w-4 text-warning" /> : <Play className="h-4 w-4 text-success" />}
                        </Button>
                      )}
                      {onDelete && (!canChangeStatus || canChangeStatus(h)) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onDelete(h)}
                          title="Arsip/hapus host"
                          aria-label={`Arsip atau hapus ${h.name}`}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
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
