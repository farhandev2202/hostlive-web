'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight,BarChart3,Wallet,ShoppingCart,Users,Radio,CheckSquare } from 'lucide-react';
import {TrendChart,RankedBars} from '@/components/StableCharts';
import { Card,CardHeader,CardTitle,CardDescription,CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button,buttonVariants } from '@/components/ui/button';
import { buildPeriodStats } from '../period-stats';

const money=(n:number)=>'Rp '+n.toLocaleString('id-ID',{maximumFractionDigits:0});
const num=(n:number)=>n.toLocaleString('id-ID');
type Stats=ReturnType<typeof buildPeriodStats>;
type Metric='gmv'|'commission'|'closings';
const metricLabels:Record<Metric,string>={gmv:'GMV',commission:'Komisi',closings:'Closing'};
const format=(v:number,m:Metric)=>m==='closings'?num(v):money(v);
export function PeriodPerformance({month,today,stats,loading}:{month:string;today:string;stats:Stats;loading:boolean}){
 const [metric,setMetric]=useState<Metric>('gmv');
 const label=new Date(month+'-01T00:00:00Z').toLocaleDateString('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
 const metrics=[{label:'GMV sesi utama',value:money(stats.gmv),detail:stats.completed+' sesi utama selesai',icon:Wallet},{label:'Total komisi sesi',value:money(stats.commission),detail:'Komisi tercatat, bukan saldo cair',icon:Wallet},{label:'Total closing',value:num(stats.closings),detail:num(stats.viewers)+' viewers tercatat',icon:ShoppingCart},{label:'Sesi selesai',value:num(stats.completed),detail:stats.verified+' terverifikasi / '+stats.backups+' backup selesai',icon:CheckSquare},{label:'Host beraktivitas',value:num(stats.hosts),detail:'Host unik termasuk backup',icon:Users},{label:'Rata-rata GMV / sesi',value:money(stats.completed?stats.gmv/stats.completed:0),detail:'Total GMV dibagi sesi utama selesai',icon:BarChart3}];
 const maxGmv=Math.max(1,...stats.studioStats.map(s=>s.gmv));
 const totalStudio=stats.studioStats.length;
 return <section aria-labelledby="period-title" className="space-y-4">
 <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 id="period-title" className="text-base font-semibold">Performa Penjualan</h2><p className="text-xs text-muted-foreground">Berdasarkan sesi utama selesai pada bulan terpilih. Backup tidak dihitung dua kali.</p></div><Badge variant="outline">{label}{month===today.slice(0,7)?' / berjalan':month>today.slice(0,7)?' / mendatang':''}</Badge></div>
 <div className="admin-metric-grid grid gap-3">{metrics.map(x=><Card key={x.label}><CardContent className="p-4"><div className="flex items-start justify-between gap-2"><p className="text-xs font-medium text-muted-foreground">{x.label}</p><x.icon className="size-4 shrink-0 text-muted-foreground"/></div><p className="admin-metric-value mt-2 font-mono font-semibold">{loading?'—':x.value}</p><p className="mt-1 text-xs text-muted-foreground">{loading?'Memuat periode...':x.detail}</p></CardContent></Card>)}</div>
 <Card><CardHeader><div className="flex flex-wrap items-start justify-between gap-2"><div><CardTitle>GMV per studio</CardTitle><CardDescription>{label} · kontribusi terhadap total GMV sesi</CardDescription></div><Link href="/dashboard/studios" className={buttonVariants({variant:'outline',size:'sm'})}>Detail studio <ArrowUpRight className="size-3.5"/></Link></div></CardHeader><CardContent className="space-y-3">
 {loading?<p className="py-8 text-center text-sm text-muted-foreground">Memuat studio...</p>:!totalStudio?<p className="py-8 text-center text-sm text-muted-foreground">Belum ada studio.</p>:<>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{stats.studioStats.map((s,i)=><Link href={'/dashboard/studios/'+encodeURIComponent(s.id)} key={s.id} className="min-w-0 rounded-lg border border-border p-4 transition-colors hover:bg-muted/40"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="break-words text-sm">{s.name}</strong><Badge variant="outline">{s.active?'Aktif':'Nonaktif'}</Badge></div><p className="mt-2 break-words font-mono text-xl font-semibold">{money(s.gmv)}</p><div className="my-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-chart-1" style={{width:Math.max(0,s.gmv/maxGmv*100)+'%'}}/></div><p className="text-xs text-muted-foreground">{s.share.toLocaleString('id-ID',{maximumFractionDigits:1})}% kontribusi · {s.sessions} sesi selesai</p><div className="mt-3 grid grid-cols-2 gap-2 text-xs">{[['Komisi',money(s.commission)],['Closing',num(s.closings)],['GMV / sesi',money(s.avgGmv)],['Viewers',num(s.viewers)]].map(([k,v])=><div key={k}><span className="block text-muted-foreground">{k}</span><strong className="block break-words font-mono">{v}</strong></div>)}</div><span className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">Lihat rincian <ArrowUpRight className="size-3"/></span></Link>)}</div>
 <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-3 text-sm"><strong>Total {totalStudio} studio</strong><strong className="font-mono">{money(stats.gmv)}</strong></div>
 </>}
 </CardContent></Card>
 <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
 <Card className="min-w-0"><CardHeader><div className="flex flex-wrap justify-between gap-2"><div><CardTitle>Tren harian</CardTitle><CardDescription>{label} · hari tanpa sesi bernilai nol</CardDescription></div><div className="flex flex-wrap gap-1">{(Object.keys(metricLabels) as Metric[]).map(m=><Button size="sm" key={m} variant={m===metric?'default':'outline'} onClick={()=>setMetric(m)} aria-pressed={m===metric}>{metricLabels[m]}</Button>)}</div></div></CardHeader><CardContent>{loading?<div className="grid h-56 place-items-center text-sm text-muted-foreground">Memuat grafik...</div>:stats.daily.length===0?<div className="grid h-56 place-items-center text-sm text-muted-foreground">Belum ada hari berjalan pada bulan ini.</div>:<TrendChart label={metricLabels[metric]} points={stats.daily.map(d=>({label:d.date.slice(-2),detail:d.date,value:d[metric]}))} format={v=>format(v,metric)}/>}</CardContent></Card>
 <Card className="min-w-0"><CardHeader><CardTitle>Perbandingan {metricLabels[metric]} studio</CardTitle><CardDescription>{label} · seluruh studio aktif dan studio dengan sesi historis</CardDescription></CardHeader><CardContent>{loading||!totalStudio?<div className="grid h-56 place-items-center text-sm text-muted-foreground">{loading?'Memuat grafik...':'Belum ada studio.'}</div>:<RankedBars label={metricLabels[metric]} rows={stats.studioStats.map(s=>({label:s.name,value:s[metric]})).sort((a,b)=>b.value-a.value)} format={v=>format(v,metric)}/>}</CardContent></Card>
 </div>
 <Card><CardHeader><CardTitle>Top 5 host · {label}</CardTitle><CardDescription>GMV sesi utama selesai berdasarkan pemilik sesi</CardDescription></CardHeader><CardContent className="divide-y divide-border">{loading?<p className="py-4 text-sm text-muted-foreground">Memuat...</p>:stats.topHosts.length?stats.topHosts.map((h,i)=><Link href={'/dashboard/hosts/'+encodeURIComponent(h.id)} key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-muted/30"><div><strong className="text-sm">{i+1}. {h.name}</strong><p className="text-xs text-muted-foreground">{h.sessions} sesi selesai</p></div><strong className="font-mono text-sm">{money(h.gmv)}</strong></Link>):<p className="py-4 text-sm text-muted-foreground">Belum ada sesi selesai.</p>}</CardContent></Card>
 </section>;
}
