"use client";

import { Badge } from '@/components/ui/badge';
import type { HostReport, Target } from '../types';

interface ReportsTableProps {
  reportData: HostReport[];
  targets: Target[];
  month: string;
  loading?: boolean;
}

function formatCurrency(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

function formatMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  return `${Math.floor(safe / 60)}j ${safe % 60}m`;
}

function progress(value: number, target: number): number {
  if (!Number.isFinite(target) || target <= 0) return 0;
  return Math.min((value / target) * 100, 100);
}

export function ReportsTable({ reportData, targets, loading = false }: ReportsTableProps) {
  if (loading) {
    return (
      <div className="px-6 py-8 text-center text-sm text-muted-foreground" role="status">
        Memuat data...
      </div>
    );
  }

  if (reportData.length === 0) {
    return (
      <div className="px-6 py-8 text-center text-sm text-muted-foreground" role="status">
        Belum ada data untuk bulan ini.
      </div>
    );
  }

  const getTargetForHost = (hostId: string) => targets.find((t) => t.hostId === hostId);

  return (
    <>
      {/* Mobile & Tablet Card Grid (< lg) */}
      <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:gap-3 sm:divide-y-0 sm:p-4 xl:hidden">
        {reportData.map((r) => {
          const target = getTargetForHost(r.hostId);
          const gmvProgress = target ? progress(r.gmv, target.targetGmv) : 0;
          return (
            <div key={r.hostId} className="space-y-3 px-4 py-4 sm:rounded-lg sm:border sm:border-border sm:p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground">{r.hostName}</span>
                {r.active ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Nonaktif</Badge>}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md bg-muted/50 px-2.5 py-1.5">
                  <div className="text-muted-foreground">GMV</div>
                  <div className="font-mono font-semibold text-foreground">{formatCurrency(r.gmv)}</div>
                </div>
                <div className="rounded-md bg-muted/50 px-2.5 py-1.5">
                  <div className="text-muted-foreground">Komisi</div>
                  <div className="font-mono font-semibold text-foreground">{formatCurrency(r.commission)}</div>
                </div>
                <div className="rounded-md bg-muted/50 px-2.5 py-1.5">
                  <div className="text-muted-foreground">Sesi / Backup</div>
                  <div className="font-mono text-foreground">{r.sessions} / {r.backupSessions} ({formatMinutes(r.minutes + r.backupMinutes)})</div>
                </div>
                <div className="rounded-md bg-muted/50 px-2.5 py-1.5">
                  <div className="text-muted-foreground">Viewers / Closing</div>
                  <div className="font-mono text-foreground">{r.viewers.toLocaleString('id-ID')} / {r.closings}</div>
                </div>
              </div>

              {target && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Target GMV</span>
                    <span className="font-mono">{gmvProgress.toFixed(1)}% ({formatCurrency(target.targetGmv)})</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${gmvProgress}%` }} />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop Table (lg+) */}
      <div className="hidden overflow-x-auto xl:block report-table-scroll">
        <table className="report-table w-full text-left text-sm">
          <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="report-host-cell px-6 py-3">Host</th>
              <th className="px-6 py-3">Status</th>
              <th className="px-6 py-3 text-right">Sesi</th>
              <th className="px-6 py-3 text-right">Backup</th>
              <th className="px-6 py-3 text-right">Jam Kerja</th>
              <th className="px-6 py-3 text-right">Viewers</th>
              <th className="px-6 py-3 text-right">GMV</th>
              <th className="px-6 py-3 text-right">Komisi</th>
              <th className="px-6 py-3 text-right">Closing</th>
              <th className="px-6 py-3 text-right">GMV/Jam</th>
              <th className="px-6 py-3 text-right">Closing/Sesi</th>
              <th className="px-6 py-3 text-right">AOV</th>
              <th className="px-6 py-3 text-right">Verified</th>
              <th className="px-6 py-3">Target GMV</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {reportData.map((r) => {
              const target = getTargetForHost(r.hostId);
              const gmvProgress = target ? progress(r.gmv, target.targetGmv) : 0;
              const gmvPerHour = r.minutes > 0 ? r.gmv / (r.minutes / 60) : 0;
              const closingPerSession = r.sessions > 0 ? r.closings / r.sessions : 0;
              const aov = r.closings > 0 ? r.gmv / r.closings : 0;
              const verifiedPct = r.sessions > 0 ? (r.verified / r.sessions) * 100 : 0;
              return (
                <tr key={r.hostId} className="transition-colors hover:bg-muted/30">
                  <td className="report-host-cell whitespace-nowrap px-6 py-3.5 font-medium text-foreground">{r.hostName}</td>
                  <td className="px-6 py-3.5">
                    {r.active ? (
                      <Badge variant="success">Aktif</Badge>
                    ) : (
                      <Badge variant="secondary">Nonaktif</Badge>
                    )}
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono text-muted-foreground">{r.sessions}</td>
                  <td className="px-6 py-3.5 text-right font-mono text-muted-foreground">{r.backupSessions}</td>
                  <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono text-muted-foreground">
                    {formatMinutes(r.minutes + r.backupMinutes)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono text-muted-foreground">
                    {r.viewers.toLocaleString('id-ID')}
                  </td>
                  <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono font-medium text-foreground">
                    {formatCurrency(r.gmv)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono text-muted-foreground">
                    {formatCurrency(r.commission)}
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono text-muted-foreground">{r.closings}</td>
                  <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono text-muted-foreground">{formatCurrency(Math.round(gmvPerHour))}</td>
                  <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono text-muted-foreground">{closingPerSession.toLocaleString("id-ID",{maximumFractionDigits:2,minimumFractionDigits:1})}</td>
                  <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono text-muted-foreground">{formatCurrency(Math.round(aov))}</td>
                  <td className="whitespace-nowrap px-6 py-3.5 text-right font-mono text-muted-foreground">{verifiedPct.toFixed(0)}%</td>
                  <td className="min-w-44 px-6 py-3.5">
                    {target ? (
                      <div className="space-y-1">
                        <div className="text-xs text-muted-foreground">
                          {formatCurrency(r.gmv)} / {formatCurrency(target.targetGmv)}
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary transition-all duration-500"
                            style={{ width: `${gmvProgress}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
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
