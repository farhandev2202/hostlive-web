"use client";

import { useMemo, useState } from 'react';
import { CalendarRange, Radio } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { fmtActualSessionTime, hhmm, jakartaDate, jakartaMinutes } from '@/lib/time';
import {sessionBoardSlots,studioScheduleName,type BoardStudio} from '@/lib/session-work-plan';
import type { Session } from '../types';

export interface SlotBoardStudio extends BoardStudio {name:string;active?:boolean}
interface SlotBoardProps {
  sessions: Session[];
  studios: SlotBoardStudio[];
  month: string;
  from: string;
  to: string;
  date: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onDateChange: (value: string) => void;
  onEditSession?: (session:Session)=>void;
  onAddSession?: (studioId:string,date:string,start:number,end:number,flexible:boolean)=>void;
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function datesBetween(from: string, to: string): string[] {
  if (!from || !to || from > to) return [];
  const list: string[] = [];
  let cursor = from;
  let guard = 0;
  while (cursor <= to && guard < 62) {
    list.push(cursor);
    cursor = shiftDate(cursor, 1);
    guard++;
  }
  return list;
}

export function SlotBoard({
  sessions,
  studios: allStudios,
  month,
  from,
  to,
  date,
  onFromChange,
  onToChange,
  onDateChange,onEditSession,onAddSession,
}: SlotBoardProps) {
  const [studioFilter,setStudioFilter]=useState('');
  const [hostFilter,setHostFilter]=useState('');
  const studios=allStudios.filter(studio=>!studioFilter||studio.id===studioFilter);
  const hosts=[...new Map(sessions.map(session=>[session.hostId,session.hostName]))].sort((a,b)=>a[1].localeCompare(b[1]));
  const dates = useMemo(() => datesBetween(from, to), [from, to]);

  const mainSessions = useMemo(
    () => sessions.filter((s) => !s.coverOf),
    [sessions],
  );

  const byStudioDate = useMemo(() => {
    const map = new Map<string, Session[]>();
    for (const s of mainSessions) {
      if(hostFilter&&s.hostId!==hostFilter)continue;
      const key = `${s.studioId}|${s.date}`;
      const list = map.get(key) || [];
      list.push(s);
      map.set(key, list);
    }
    return map;
  }, [mainSessions,hostFilter]);

  const daySessions = useMemo(
    () => mainSessions.filter((s) => s.date === date),
    [mainSessions, date],
  );

  const monthStart = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const monthEnd = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;

  const totalFilled=mainSessions.filter(s=>s.date>=from&&s.date<=to&&(!hostFilter||s.hostId===hostFilter)&&(!studioFilter||s.studioId===studioFilter)).length;

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-signal" />
            Papan Slot Studio
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            {from} s.d. {to} · {totalFilled} sesi tercatat
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            value={from}
            min={monthStart}
            max={to || monthEnd}
            onChange={(e) => onFromChange(e.target.value)}
            className="w-40"
            aria-label="Slot dari tanggal"
          />
          <Input
            type="date"
            value={to}
            min={from || monthStart}
            max={monthEnd}
            onChange={(e) => onToChange(e.target.value)}
            className="w-40"
            aria-label="Slot sampai tanggal"
          />
          <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-signal" />Live</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-foreground/25" />Terisi</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] border border-border" />Kosong</span>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-5 pt-2">
        {studios.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada studio aktif.</p>
        ) : dates.length === 0 ? (
          <p className="text-sm text-muted-foreground">Rentang tanggal tidak valid.</p>
        ) : (
          <>
            {/* Matriks studio × tanggal */}
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-0 text-left text-xs">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-10 bg-card px-2 py-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      Studio
                    </th>
                    {dates.map((d) => (
                      <th
                        key={d}
                        className={cn(
                          'px-1 py-2 text-center font-mono text-[10px] tabular-nums',
                          d === date ? 'text-signal' : 'text-muted-foreground',
                        )}
                      >
                        {d.slice(8)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {studios.map((studio) => {

                    return (
                      <tr key={studio.id}>
                        <td className="sticky left-0 z-10 whitespace-nowrap bg-card px-2 py-1.5 font-medium text-foreground">
                          {studio.name}
                        </td>
                        {dates.map((d) => {
                          const list = byStudioDate.get(`${studio.id}|${d}`) || [];
                          const filled=list.length;
                          const live = list.some((s) => s.status === 'berjalan');
                          const full=!hostFilter&&filled>0&&sessionBoardSlots(studio,d,list).every(s=>!!s.session);
                          return (
                            <td key={d} className="p-0.5">
                              <button
                                type="button"
                                onClick={() => onDateChange(d)}
                                title={
                                  filled > 0
                                    ? `${d} — ${filled} sesi\n${list.map((s) => `${s.hostName} ${fmtActualSessionTime(s)} (${s.status})`).join('\n')}`
                                    : `${d} — kosong`
                                }
                                className={cn(
                                  'relative flex h-7 w-full min-w-[28px] items-center justify-center rounded-[4px] border font-mono text-[10px] tabular-nums transition-colors',
                                  d === date ? 'ring-1 ring-signal/50' : '',
                                  live
                                    ? 'border-signal/40 bg-signal/15 font-semibold text-signal'
                                    : full
                                      ? 'border-success/40 bg-success/15 text-success'
                                      : filled > 0
                                        ? 'border-foreground/15 bg-muted text-foreground/70'
                                        : 'border-dashed border-border/80 text-muted-foreground hover:border-foreground/25',
                                )}
                              >
                                {filled > 0 ? filled : '·'}
                                {live && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-signal" />}
                       </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Detail jam untuk tanggal terpilih */}
            <div className="space-y-4 border-t border-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Detail slot — {date}
                </div>
                <Input
                  type="date"
                  value={date}
                  min={from}
                  max={to}
                  onChange={(e) => onDateChange(e.target.value)}
                  className="w-40"
                  aria-label="Tanggal detail slot"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <select aria-label="Studio di papan" value={studioFilter} onChange={e=>setStudioFilter(e.target.value)} className="rounded-md border border-input bg-background p-2 text-sm">
                  <option value="">Semua studio</option>
                  {allStudios.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <select aria-label="Host di papan" value={hostFilter} onChange={e=>setHostFilter(e.target.value)} className="rounded-md border border-input bg-background p-2 text-sm">
                  <option value="">Semua host</option>
                  {hosts.map(([id,name])=><option key={id} value={id}>{name}</option>)}
                </select>
              </div>
              <p className="text-xs text-muted-foreground">Klik sesi untuk mengedit. Slot kosong mengikuti jam kerja studio dan dapat diisi manual.</p>
              {studios.map((studio) => {
                const studioSessions = daySessions.filter((s) => s.studioId === studio.id);
                const boardStudio=date>=jakartaDate()?{...studio,openHour:0,closeHour:24,dates24h:[date],campaigns:[],dailyOperations:[],dailyOperation:undefined,config:undefined}:studio;
                const hours=sessionBoardSlots(boardStudio,date,studioSessions).filter(slot=>!hostFilter||slot.session?.hostId===hostFilter);
                return (
                  <div key={studio.id}>
                    <div className="mb-2 flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                        {studio.name}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                        {hours.filter(s=>s.session).length} sesi · {hours.filter(s=>!s.session).length} slot kosong
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                      {hours.map((slot)=>{
                       const {start,end,session}=slot;
                       const schedule=date>=jakartaDate()?'Studio 24 jam':studioScheduleName(studio,date,start);
                       const status=session?.status==='berjalan'?'Live':session?.status==='menunggu_hasil'?'Menunggu hasil':session?'Selesai':'Kosong';
                       const live=session?.status==='berjalan',editable=session?.status==='selesai'&&!!onEditSession;
                       const now=jakartaMinutes(),today=jakartaDate();
                       const manualEnd=slot.flexible&&date===today?Math.min(end,now):end;
                       const canAdd=!session&&studio.active!==false&&!!onAddSession&&(date<today||date===today&&manualEnd<=now)&&manualEnd>start;
                       const label=hhmm(start)+'–'+hhmm(end);
                       return <button key={session?.id??'empty-'+start+'-'+end} type="button" disabled={!editable&&!canAdd} onClick={()=>{if(editable&&session)onEditSession?.(session);else if(canAdd)onAddSession?.(studio.id,date,start,manualEnd,slot.flexible)}} aria-label={label+' '+(session?session.hostName:slot.flexible?'Fleksibel kosong':'Kosong')+(editable?', edit sesi':canAdd?', tambah sesi':'')} className={cn('min-h-12 min-w-0 rounded-md border px-2 py-1.5 text-left focus-visible:ring-2 focus-visible:ring-ring',live?'border-signal/40 bg-signal/10 text-signal':session?'border-border bg-muted':'border-dashed border-border text-muted-foreground',editable||canAdd?'hover:border-primary hover:bg-accent':'disabled:cursor-default')}>
                         <span className="block font-mono text-[11px] font-medium tabular-nums">{label}</span><span className="block truncate text-xs">{session?session.hostName:slot.flexible?'Fleksibel · kosong':'Kosong'}{live?' · Live':session?.status==='menunggu_hasil'?' · Menunggu':''}</span>
                         <span className="block truncate text-[10px] text-muted-foreground" title={schedule}>{schedule}</span>
                       </button>
                      })}
                    </div>
                  </div>
                );
              })}

              {daySessions.some((s) => s.status === 'berjalan') && (
                <div className="flex items-center gap-2 text-xs text-signal">
                  <Radio className="h-3.5 w-3.5" /> Ada sesi yang sedang live pada tanggal ini.
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
