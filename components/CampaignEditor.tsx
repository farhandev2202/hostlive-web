'use client';
import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Card,CardContent,CardHeader,CardTitle} from '@/components/ui/card';
import {Badge} from '@/components/ui/badge';
import {updateStudio} from '@/lib/api-service';
import {HOUR,wibHour,supportsCampaign} from '@/lib/campaign';
import {defaultStudioConfig} from '@/lib/studio-config';
import type {Studio} from '@/features/studios/types';
export function CampaignEditor({studio,onClose,onSaved}:{studio:Studio;onClose:()=>void;onSaved:()=>Promise<void>}){
 const [current,setCurrent]=useState(studio),[name,setName]=useState(''),[start,setStart]=useState(()=>wibHour(Math.floor(Date.now()/HOUR)*HOUR)),[end,setEnd]=useState(()=>wibHour(Math.floor(Date.now()/HOUR)*HOUR+24*HOUR)),[manual,setManual]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const now=Date.now(),campaigns=current.campaigns??[],eligible=current.active&&!current.archived&&supportsCampaign(current.config??defaultStudioConfig());
 async function save(data:Record<string,unknown>){if(busy)return;setBusy(true);setError('');try{const r=await updateStudio(current.id,data);if(!r.ok){setError(r.err);return}setCurrent(r.studio);await onSaved()}catch{setError('Gagal menyimpan campaign.')}finally{setBusy(false)}}
 return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Pengaturan campaign">
 <Card className="max-h-[90vh] w-full max-w-xl overflow-y-auto"><CardHeader><CardTitle>Campaign - {current.name}</CardTitle><p className="text-sm text-muted-foreground">Jam normal {String(current.openHour).padStart(2,'0')}:00 - {String(current.closeHour).padStart(2,'0')}:00 WIB tetap tersimpan. Campaign menambah jam operasional sementara, sesi tetap 60 menit.</p></CardHeader>
 <CardContent className="space-y-4">
 {error&&<p className="text-sm text-destructive" role="alert">{error}</p>}
 {!eligible?<p className="text-sm text-muted-foreground">Tersedia untuk studio reguler aktif, sesi 60 menit, tanpa penugasan shift tetap. Izin host studio dan aturan backup tetap berlaku.</p>:<form className="space-y-3" onSubmit={e=>{e.preventDefault();void save({action:'campaign.start',name,start,end:manual?null:end})}}>
 <label className="block text-sm">Nama campaign<Input required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="Campaign 12.12"/></label>
 <label className="block text-sm">Mulai berlaku (WIB, jam bulat)<Input required type="datetime-local" step={3600} value={start} onChange={e=>setStart(e.target.value)}/></label>
 <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={manual} onChange={e=>setManual(e.target.checked)}/> Diakhiri manual</label>
 {!manual&&<label className="block text-sm">Akhir campaign (WIB, jam bulat)<Input required type="datetime-local" step={3600} value={end} onChange={e=>setEnd(e.target.value)}/></label>}
 <p className="text-xs text-muted-foreground">Akhir campaign tidak menghentikan sesi aktif. Akhiri manual berlaku pada batas jam berikutnya agar slot tetap utuh.</p>
 <Button type="submit" disabled={busy}>Simpan campaign</Button></form>}
 <div className="space-y-2 border-t pt-3"><h3 className="font-medium">Riwayat dan rencana</h3>{campaigns.length===0&&<p className="text-sm text-muted-foreground">Belum ada campaign.</p>}
 {[...campaigns].sort((a,b)=>b.start-a.start).map(c=>{const planned=c.start>now,active=!planned&&(c.end===null||c.end>now);return <div key={c.start} className="rounded-lg border p-3 space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{c.name}</strong><Badge variant="secondary">{planned?'Terjadwal':active?'Berlangsung':'Selesai'}</Badge></div><p className="text-xs">{wibHour(c.start).replace('T',' ')} sampai {c.end===null?'manual':wibHour(c.end).replace('T',' ')} WIB</p>{active&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>{if(window.confirm('Akhiri campaign pada batas jam berikutnya?'))void save({action:'campaign.end'})}}>Akhiri campaign</Button>}{planned&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>{if(window.confirm('Batalkan campaign terjadwal ini?'))void save({action:'campaign.cancel',start:c.start})}}>Batalkan</Button>}</div>})}</div>
 <Button variant="outline" disabled={busy} onClick={onClose}>Tutup</Button>
 </CardContent></Card></div>
}
