"use client";

import { useMemo } from 'react';
import { CalendarRange, Radio, Pencil } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { hhmm, jakartaDate, jakartaMinutes } from '@/lib/time';
import {adaptivePlan,occupiedSlotEnd,type DailyOperation} from '@/lib/studio-adaptive';
import type { Session } from '../types';

export interface SlotBoardStudio {
  id: string;
  name: string;
  openHour: number;
  closeHour: number;
  dates24h?: string[];
  active?:boolean;
  dailyOperations?:DailyOperation[];
}

function boardBlocks(studio:SlotBoardStudio,date:string,sessions:Session[]):number[]{
 const operation=studio.dailyOperations?.find(d=>d.date===date),allDay=studio.dates24h?.includes(date);
 const planned=operation?adaptivePlan(operation,date):[{start:allDay?0:studio.openHour*60,end:allDay?1440:studio.closeHour*60}];
 const blocks=new Set<number>();
 for(const range of [...planned,...sessions.map(s=>({start:s.slotStart,end:occupiedSlotEnd(s)}))])for(let m=Math.floor(range.start/30)*30;m<range.end;m+=30)blocks.add(m);
 return [...blocks].sort((a,b)=>a-b);
}
function filledSlots(studio:SlotBoardStudio,date:string,sessions:Session[]):number{
 return boardBlocks(studio,date,sessions).filter(m=>sessions.some(s=>s.slotStart<m+30&&occupiedSlotEnd(s)>m)).length;
}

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
  onAddSession?: (studioId:string,date:string,start:number,end:number)=>void;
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
  studios,
  month,
  from,
  to,
  date,
  onFromChange,
  onToChange,
  onDateChange,onEditSession,onAddSession,
}: SlotBoardProps) {
  const dates = useMemo(() => datesBetween(from, to), [from, to]);

  const mainSessions = useMemo(
    () => sessions.filter((s) => !s.coverOf),
    [sessions],
  );

  const byStudioDate = useMemo(() => {
    const map = new Map<string, Session[]>();
    for (const s of mainSessions) {
      const key = `${s.studioId}|${s.date}`;
      const list = map.get(key) || [];
      list.push(s);
      map.set(key, list);
    }
    return map;
  }, [mainSessions]);

  const daySessions = useMemo(
    () => mainSessions.filter((s) => s.date === date),
    [mainSessions, date],
  );

  const monthStart = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const monthEnd = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;

  const totalCapacity = studios.reduce(
    (acc, studio) => acc + dates.reduce((sum,d)=>sum+boardBlocks(studio,d,byStudioDate.get(studio.id+"|"+d)??[]).length,0),
    0,
  );
  const totalFilled = dates.reduce(
    (acc, d) =>
      acc +
      studios.reduce(
        (sum, studio) => sum + filledSlots(studio, d, byStudioDate.get(`${studio.id}|${d}`) || []),
        0,
      ),
    0,
  );

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-signal" />
            Papan Slot Studio
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            {from} s.d. {to} · {totalFilled}/{totalCapacity} blok 30 menit terisi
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
                          const slots=boardBlocks(studio,d,list).length;
                          const filled = filledSlots(studio,d,list);
                          const live = list.some((s) => s.status === 'berjalan');
                          const ratio = slots > 0 ? filled / slots : 0;
                          return (
                            <td key={d} className="p-0.5">
                              <button
                                type="button"
                                onClick={() => onDateChange(d)}
                                title={
                                  filled > 0
                                    ? `${d} — ${filled}/${slots} blok 30m\n${list.map((s) => `${s.hostName} ${hhmm(s.slotStart)} (${s.status})`).join('\n')}`
                                    : `${d} — kosong`
                                }
                                className={cn(
                                  'relative flex h-7 w-full min-w-[28px] items-center justify-center rounded-[4px] border font-mono text-[10px] tabular-nums transition-colors',
                                  d === date ? 'ring-1 ring-signal/50' : '',
                                  live
                                    ? 'border-signal/40 bg-signal/15 font-semibold text-signal'
                                    : ratio >= 1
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

              <p className="text-xs text-muted-foreground">Klik slot terisi atau nama sesi untuk mengedit. Slot kosong yang sudah lewat dapat diisi manual.</p>
              {studios.map((studio) => {
                const studioSessions = daySessions.filter((s) => s.studioId === studio.id);
                const hours=boardBlocks(studio,date,studioSessions);
                return (
                  <div key={studio.id}>
                    <div className="mb-2 flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                        {studio.name}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                        {filledSlots(studio,date,studioSessions)} / {hours.length} blok 30m terisi
                      </span>
                    </div>
                    <div className="operational-slot-grid">
                      {hours.map((slotStart) => {
                        const slotEnd = slotStart + 30;
                        const matches=studioSessions.filter(s=>s.slotStart<slotEnd&&occupiedSlotEnd(s)>slotStart);
                        const match=matches[0];
                        const editable=matches.length===1&&match?.status==="selesai"&&!!onEditSession;
                        const canAdd=!match&&studio.active!==false&&!!onAddSession&&slotEnd<1440&&(date<jakartaDate()||date===jakartaDate()&&slotEnd<=jakartaMinutes());
                        const label = hhmm(slotStart);
                        const live = match?.status === 'berjalan';
                        const timeLabel = match
                          ? `${String(Math.floor(match.slotStart / 60)).padStart(2, '0')}:${String(match.slotStart % 60).padStart(2, '0')}–${hhmm(occupiedSlotEnd(match))}`
                          : `${label}`;
                        return (
                          <button type="button"
                            key={slotStart}
                            disabled={!editable&&!canAdd&&matches.length<2}
                            onClick={()=>{if(matches.length>1){const summary=document.getElementById("session-choice-"+studio.id);if(summary?.parentElement instanceof HTMLDetailsElement)summary.parentElement.open=true;summary?.focus()}else if(editable)onEditSession?.(match);else if(canAdd)onAddSession?.(studio.id,date,slotStart,slotEnd)}}
                            aria-label={matches.length>1?label+" beberapa sesi, lihat daftar":match?timeLabel+" "+match.hostName+(editable?", edit sesi":", sesi belum selesai"):label+(canAdd?", tambah sesi manual":", kosong")}
                            title={match ? `${timeLabel} — ${match.hostName} (${match.status})` : `${label} — kosong`}
                            className={cn(
                              'flex min-h-9 items-center justify-center rounded-[4px] border font-mono text-[10px] tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default',editable||canAdd?'hover:border-primary hover:bg-accent cursor-pointer':'',
                              live
                                ? 'border-signal/40 bg-signal/10 font-semibold text-signal'
                                : match
                                  ? 'border-foreground/15 bg-muted text-foreground/70'
                                  : 'border-dashed border-border/80 text-muted-foreground hover:border-foreground/25',
                            )}
                          >
                            {label}{matches.length>1?" · "+matches.length:""}
                          </button>
                        );
                      })}
                    </div>
                    {!!studioSessions.length&&<details className="mt-2 rounded-md border border-border px-3 py-2"><summary id={"session-choice-"+studio.id} tabIndex={0} className="cursor-pointer text-xs font-medium">{studioSessions.length} sesi pada tanggal ini</summary><div className="mt-2 divide-y divide-border">{[...studioSessions].sort((a,b)=>a.slotStart-b.slotStart).map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span><strong>{s.hostName}</strong> <span className="text-xs text-muted-foreground">{hhmm(s.slotStart)}–{hhmm(occupiedSlotEnd(s))} · {s.status==="selesai"?"Selesai":s.status==="berjalan"?"Live":"Menunggu hasil"}</span></span>{s.status==="selesai"&&onEditSession&&<button type="button" onClick={()=>onEditSession(s)} className="flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"><Pencil className="size-3"/> Edit</button>}</div>)}</div></details>}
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
