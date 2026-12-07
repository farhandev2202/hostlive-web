"use client";

import Link from 'next/link';
import {studioModeLabel,defaultStudioConfig} from '@/lib/studio-config';
import { Edit3,Clock,CalendarDays,ChevronDown } from 'lucide-react';
import {hhmm} from '@/lib/time';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Studio } from '../types';

interface StudioTableProps {
  studios: Studio[];
  loading?: boolean;
  onEdit?: (studio: Studio) => void;
  onManage?: (studio: Studio, action: 'archive'|'restore'|'delete')=>void;
  busy?:boolean;
  onCampaign?:(studio:Studio)=>void;
  onWorkOptions?:(studio:Studio)=>void;
}

function mode(s:Studio){const r=s.dailyOperation?.revisions.at(-1);return s.dailyOperation?.enabled?(r?(r.option?.name??(r.mode==='single'?'Sendiri':'Rotasi'))+' · '+(r.duration===null?'Fleksibel':r.duration+'m'):'Jam kerja'):studioModeLabel((s.config??defaultStudioConfig()).mode)+' / '+(s.config?.duration===null?'Fleksibel':(s.config?.duration??60)+'m')}
function hours(s:Studio){const r=s.dailyOperation?.revisions.at(-1);return s.dailyOperation?.enabled?(r?hhmm(r.open)+'–'+hhmm(r.close):'Belum dikonfirmasi'):hhmm(s.openHour*60)+'–'+hhmm(s.closeHour*60)}
export function StudioTable({ studios, loading = false, onEdit,onManage,onCampaign,onWorkOptions,busy=false }: StudioTableProps) {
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
        Tidak ada studio yang sesuai.
      </div>
    );
  }

  const actions=(s:Studio)=><div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
    {!s.archived&&onEdit&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>onEdit(s)}><Edit3 className="size-3.5"/> Edit</Button>}
    {!s.archived&&onWorkOptions&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>onWorkOptions(s)}><Clock className="size-3.5"/> Jam kerja</Button>}
    {!s.archived&&onCampaign&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>onCampaign(s)}><CalendarDays className="size-3.5"/> Campaign</Button>}
    {onManage&&<details className="relative"><summary className="flex h-8 cursor-pointer list-none items-center gap-1 rounded-lg px-2 text-xs font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">Lainnya <ChevronDown className="size-3"/></summary><div className="flex flex-wrap gap-1 pt-1"><Button variant="outline" size="sm" disabled={busy} onClick={()=>onManage(s,s.archived?'restore':'archive')}>{s.archived?'Pulihkan':'Arsipkan'}</Button><Button variant="outline" size="sm" disabled={busy} className="text-destructive" onClick={()=>onManage(s,'delete')}>Hapus</Button></div></details>}
  </div>;
  return (
    <>
      {/* Mobile Card View */}
      <div className="divide-y divide-border lg:hidden">
        {studios.map((s) => (
          <div key={s.id} className="space-y-2.5 px-4 py-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Link href={'/dashboard/studios/'+encodeURIComponent(s.id)} className="block font-semibold hover:underline">#{s.sortOrder} {s.name}</Link>
                <div className="mt-0.5 font-mono text-xs text-muted-foreground">
                  Operasional: {hours(s)}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="outline">{mode(s)}</Badge>
              {s.archived ? <Badge variant="secondary">Diarsipkan</Badge> : s.active ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Nonaktif</Badge>}
              {s.dates24h.length > 0 && <Badge variant="secondary">{s.dates24h.length} tgl 24j</Badge>}
              <span className="text-muted-foreground">
                {s.allowedHostIds === null ? 'Semua host' : `${s.allowedHostIds.length} host diizinkan`}
              </span>
            </div>
            {actions(s)}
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
                <td className="px-6 py-3.5 font-medium text-foreground"><Link href={'/dashboard/studios/'+encodeURIComponent(s.id)} className="hover:underline">{s.name}</Link><p className="text-xs text-muted-foreground">{mode(s)}</p></td>
                <td className="px-6 py-3.5 font-mono text-muted-foreground">
                  {hours(s)}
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
                  {s.archived ? <Badge variant="secondary">Diarsipkan</Badge> : s.active ? (
                    <Badge variant="success">Aktif</Badge>
                  ) : (
                    <Badge variant="secondary">Nonaktif</Badge>
                  )}
                </td>
                <td className="px-6 py-3.5 text-right">
                  {actions(s)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
