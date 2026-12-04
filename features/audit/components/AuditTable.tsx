"use client";

import { Fragment } from 'react';
import { Plus, Minus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { AuditEntry } from '../types';

interface AuditTableProps {
  logs: AuditEntry[];
  loading?: boolean;
  expandedId: number | null;
  onToggleExpand: (id: number) => void;
}

function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  const utc = d.getTime() + d.getTimezoneOffset() * 60000;
  const jakarta = new Date(utc + 7 * 3600000);
  const date = jakarta.toLocaleDateString('id-ID');
  const time = jakarta.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  return `${date} ${time}`;
}

export function AuditTable({ logs, loading = false, expandedId, onToggleExpand }: AuditTableProps) {
  if (loading) {
    return (
      <div className="px-6 py-8 text-center text-sm text-muted-foreground" role="status">
        Memuat data...
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="px-6 py-8 text-center text-sm text-muted-foreground" role="status">
        Tidak ada log audit untuk filter ini.
      </div>
    );
  }

  return (
    <>
      {/* Mobile Card View */}
      <div className="divide-y divide-border lg:hidden">
        {logs.map((log) => (
          <div key={log.id} className="space-y-2 px-4 py-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="default">{log.action}</Badge>
                  <Badge variant="secondary">{log.entityType}</Badge>
                </div>
                <div className="mt-1 text-sm font-medium text-foreground">{log.actorName}</div>
                <div className="font-mono text-[11px] text-muted-foreground">{formatTimestamp(log.at)}</div>
              </div>
              {(log.before || log.after) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onToggleExpand(log.id)}
                  aria-label={`Lihat detail audit ${log.id}`}
                >
                  {expandedId === log.id ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{log.summary}</p>
            {expandedId === log.id && (
              <div className="space-y-2 rounded-lg bg-muted/40 p-3">
                <div>
                  <div className="mb-1 text-[11px] font-semibold uppercase text-muted-foreground">Sebelum</div>
                  <pre className="max-h-48 overflow-auto rounded border border-border bg-card p-2 font-mono text-[11px]">
                    {log.before ? JSON.stringify(log.before, null, 2) : '(tidak ada)'}
                  </pre>
                </div>
                <div>
                  <div className="mb-1 text-[11px] font-semibold uppercase text-muted-foreground">Sesudah</div>
                  <pre className="max-h-48 overflow-auto rounded border border-border bg-card p-2 font-mono text-[11px]">
                    {log.after ? JSON.stringify(log.after, null, 2) : '(tidak ada)'}
                  </pre>
                </div>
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
              <th className="px-6 py-3">Waktu</th>
              <th className="px-6 py-3">Aktor</th>
              <th className="px-6 py-3">Aksi</th>
              <th className="px-6 py-3">Entitas</th>
              <th className="px-6 py-3">Ringkasan</th>
              <th className="px-6 py-3 text-right">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {logs.map((log) => (
              <Fragment key={log.id}>
                <tr className="transition-colors hover:bg-muted/30">
                  <td className="whitespace-nowrap px-6 py-3.5 font-mono text-xs text-muted-foreground">
                    {formatTimestamp(log.at)}
                  </td>
                  <td className="px-6 py-3.5 font-medium text-foreground">{log.actorName}</td>
                  <td className="px-6 py-3.5">
                    <Badge variant="default">{log.action}</Badge>
                  </td>
                  <td className="px-6 py-3.5">
                    <Badge variant="secondary">{log.entityType}</Badge>
                    <div className="mt-1 font-mono text-xs text-muted-foreground">{log.entityId}</div>
                  </td>
                  <td className="px-6 py-3.5 text-muted-foreground">{log.summary}</td>
                  <td className="px-6 py-3.5 text-right">
                    {(log.before || log.after) && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onToggleExpand(log.id)}
                        aria-label={`Lihat detail audit ${log.id}`}
                        aria-expanded={expandedId === log.id}
                      >
                        {expandedId === log.id ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                      </Button>
                    )}
                  </td>
                </tr>
                {expandedId === log.id && (
                  <tr>
                    <td colSpan={6} className="bg-muted/40 px-6 py-4">
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div className="space-y-1.5">
                          <h6 className="text-xs font-semibold uppercase text-muted-foreground">Sebelum</h6>
                          <pre className="max-h-72 overflow-auto rounded-lg border border-border bg-card p-3 font-mono text-xs text-foreground">
                            {log.before ? JSON.stringify(log.before, null, 2) : '(tidak ada)'}
                          </pre>
                        </div>
                        <div className="space-y-1.5">
                          <h6 className="text-xs font-semibold uppercase text-muted-foreground">Sesudah</h6>
                          <pre className="max-h-72 overflow-auto rounded-lg border border-border bg-card p-3 font-mono text-xs text-foreground">
                            {log.after ? JSON.stringify(log.after, null, 2) : '(tidak ada)'}
                          </pre>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
