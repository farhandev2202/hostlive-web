'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Send,RefreshCw} from 'lucide-react';
import {Card,CardContent,CardHeader,CardTitle,CardDescription} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Badge} from '@/components/ui/badge';
import {fetchApi} from '@/lib/api-service';
import {defaults,notificationLabels,type Settings,type Preferences} from '@/lib/telegram-host';

type HostRow={id:string;name:string;active:boolean;chatId:string|null;linkedAt:number|null;preferences:Preferences};
type Data={settings:Settings;configured:boolean;keyReady:boolean;username:string|null;heartbeat:number|null;error:string|null;hosts:HostRow[];history:{id:string;name:string;kind:keyof Preferences;subject:string;status:string;attempts:number;createdAt:number;sentAt:number|null;error:string|null}[];totals:Record<string,number>};
const endpoint='/api/admin/telegram';
const time=(at:number|null)=>at===null?'—':new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'short',timeStyle:'short'}).format(at)+' WIB';
const statusLabels:Record<string,string>={sent:'Terkirim',pending:'Antrean',failed:'Gagal',cancelled:'Dibatalkan'};
const keys=Object.keys(notificationLabels) as (keyof Preferences)[];
export function TelegramAdmin(){
 const [data,setData]=useState<Data|null>(null),[settings,setSettings]=useState(defaults),[token,setToken]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [manual,setManual]=useState<{hostId:string;chatId:string;url:string}|null>(null),[editing,setEditing]=useState<{hostId:string;preferences:Preferences}|null>(null);
 const pending=useRef(false),loaded=useRef(false);
 async function refresh(reset=false){
  setLoading(true);
  const result=await fetchApi<Data>(endpoint,{cache:'no-store'});
  if(result.ok){setData(result);if(reset||!loaded.current){setSettings(result.settings);loaded.current=true}}
  else setError(result.err);
  setLoading(false);
 }
 useEffect(()=>{void refresh(true)},[]);
 async function action(payload:Record<string,unknown>,success:string,reset=false){
  if(pending.current)return null;pending.current=true;setBusy(true);setError('');setMessage('');
  try{const result=await fetchApi<{username?:string;url?:string}>(endpoint,{method:'POST',body:JSON.stringify(payload)});
   if(!result.ok){setError(result.err);return null}
   setMessage(success+(result.username?' @'+result.username:''));
   if(payload.action!=='test'&&payload.action!=='pair')await refresh(reset);
   return result;
  }finally{pending.current=false;setBusy(false)}
 }
 async function save(e:FormEvent){e.preventDefault();const result=await action({action:'save',settings,...(token.trim()?{token:token.trim()}:{})},'Pengaturan disimpan.',true);if(result)setToken('')}
 const disabled=busy||loading||!data;
 const workerOnline=data?.heartbeat!=null&&Date.now()-data.heartbeat<120000&&!data.error;
 return <section className="admin-page-stack w-full min-w-0 space-y-6">
  <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="font-semibold tracking-tight">Telegram Host</h1><p className="text-sm text-muted-foreground">Pengingat sesi aktual dan hasil harian setelah import Excel, hanya untuk host.</p></div><Button variant="outline" disabled={busy||loading} onClick={()=>void refresh()}><RefreshCw className="size-4" aria-hidden="true"/> Muat ulang</Button></header>
  {error&&<p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
  {message&&<p role="status" className="text-sm text-success">{message}</p>}
  {loading&&!data&&<p role="status" className="text-sm text-muted-foreground">Memuat pengaturan...</p>}
  {data&&<>
  <form onSubmit={save} className="grid min-w-0 gap-4 xl:grid-cols-2">
   <Card><CardHeader><div className="flex flex-wrap justify-between gap-2"><CardTitle className="flex items-center gap-2"><Send className="size-4" aria-hidden="true"/> Koneksi bot</CardTitle><Badge variant={data.configured?'success':'secondary'}>{data.configured?'Token tersimpan':'Belum dikonfigurasi'}</Badge></div><CardDescription>Token disimpan terenkripsi dan tidak ditampilkan kembali.</CardDescription></CardHeader><CardContent className="space-y-4">
    <div className="space-y-1 text-sm"><p>Bot: <strong>{data.username?'@'+data.username:'—'}</strong></p><p>Worker: <strong>{workerOnline?'Aktif':'Belum aktif / terputus'}</strong></p><p className="text-xs text-muted-foreground">Heartbeat terakhir: {time(data.heartbeat)}</p>{data.error&&<p className="text-xs text-destructive">{data.error}</p>}</div>
    {!data.keyReady&&<p className="rounded-lg border border-border p-3 text-xs text-muted-foreground">Administrator server perlu mengatur TELEGRAM_ENCRYPTION_KEY (64 karakter hex) pada .env.local sebelum menyimpan token. Restart aplikasi dan worker sesudahnya.</p>}
    <Input label="Bot token baru" id="telegram-token" type="password" autoComplete="off" maxLength={150} value={token} onChange={e=>setToken(e.target.value)} disabled={disabled||!data.keyReady} placeholder={data.configured?'Kosongkan untuk mempertahankan token':'Token dari BotFather'}/>
    <Button type="button" variant="outline" disabled={disabled||(!token.trim()&&!data.configured)} onClick={()=>void action({action:'test',...(token.trim()?{token:token.trim()}:{})},'Koneksi berhasil.')}>Tes koneksi</Button>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.enabled} disabled={disabled} onChange={e=>setSettings(s=>({...s,enabled:e.target.checked}))}/> Aktifkan pengiriman notifikasi</label>
    <p className="text-xs text-muted-foreground">Worker terpisah harus berjalan untuk verifikasi Chat ID dan pengiriman pesan. Mengganti bot (bukan sekadar token bot yang sama) mengharuskan host menghubungkan ulang.</p>
   </CardContent></Card>
   <Card><CardHeader><CardTitle>Aturan notifikasi</CardTitle><CardDescription>Tidak memerlukan jadwal individual. Mengikuti slot sesi yang sedang berjalan.</CardDescription></CardHeader><CardContent className="space-y-4">
    {keys.map(k=><label key={k} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={settings[k]} disabled={disabled} onChange={e=>setSettings(s=>({...s,[k]:e.target.checked}))}/>{notificationLabels[k]}</label>)}
    <div className="grid gap-3 sm:grid-cols-2">{([{k:'before',label:'Sebelum akhir sesi (menit)'},{k:'late',label:'Toleransi lewat waktu (menit)'},{k:'viewerDelay',label:'Tunggu viewers (menit)'},{k:'repeat',label:'Ulangi (menit, 0 = tidak)'}] as const).map(x=><Input key={x.k} id={'telegram-'+x.k} label={x.label} type="number" required min={x.k==='repeat'?0:1} max={60} value={settings[x.k]} disabled={disabled} onChange={e=>setSettings(s=>({...s,[x.k]:Number(e.target.value)}))}/>)}</div>
    <p className="text-xs text-muted-foreground">Maksimal tiga pengingat lewat waktu/viewers per sesi; berhenti otomatis saat kondisi selesai. Laporan harian tidak berisi komisi karena akses host dibatasi.</p>
    <Button type="submit" disabled={disabled}>Simpan konfigurasi</Button>
   </CardContent></Card>
  </form>
  <Card><CardHeader><CardTitle>Koneksi host</CardTitle><CardDescription>{data.hosts.filter(h=>h.active&&h.chatId).length} host aktif terhubung dari {data.hosts.filter(h=>h.active).length} host aktif. Chat ID unik untuk setiap bot.</CardDescription></CardHeader><CardContent className="space-y-3">
   {manual&&<form onSubmit={async e=>{e.preventDefault();const result=await action({action:'pair',hostId:manual.hostId,chatId:manual.chatId.trim()},'Tautan aktivasi dibuat.');if(result?.url)setManual(m=>m?{...m,url:result.url!}:m)}} className="space-y-3 rounded-lg border border-border p-4">
    <p className="text-sm font-medium">Verifikasi manual — {data.hosts.find(h=>h.id===manual.hostId)?.name}</p>
    <Input label="Chat ID privat" id="telegram-manual-chat" inputMode="numeric" pattern="[1-9][0-9]{0,15}" required maxLength={16} value={manual.chatId} disabled={busy||!!manual.url} onChange={e=>setManual(m=>m?{...m,chatId:e.target.value}:m)}/>
    {manual.url?<><p className="text-xs text-muted-foreground">Berikan tautan ini hanya kepada host yang dimaksud. Berlaku 10 menit dan hanya bisa dipakai oleh Chat ID yang dimasukkan.</p><Input label="Tautan aktivasi sekali pakai" value={manual.url} readOnly/><Button type="button" variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(manual.url);setMessage('Tautan disalin.')}catch{setError('Salin tautan secara manual.')}}}>Salin tautan</Button></>:<Button type="submit" disabled={busy}>Buat tautan verifikasi</Button>}
    <Button type="button" variant="outline" disabled={busy} onClick={()=>setManual(null)}>Tutup</Button>
   </form>}
   {editing&&<form onSubmit={async e=>{e.preventDefault();if(await action({action:'preferences',hostId:editing.hostId,preferences:editing.preferences},'Preferensi host disimpan.'))setEditing(null)}} className="space-y-3 rounded-lg border border-border p-4"><p className="text-sm font-medium">Notifikasi — {data.hosts.find(h=>h.id===editing.hostId)?.name}</p>{keys.map(k=><label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editing.preferences[k]} disabled={busy} onChange={e=>setEditing(v=>v?{...v,preferences:{...v.preferences,[k]:e.target.checked}}:v)}/>{notificationLabels[k]}</label>)}<div className="flex gap-2"><Button type="submit" disabled={busy}>Simpan</Button><Button type="button" variant="outline" onClick={()=>setEditing(null)}>Batal</Button></div></form>}
   <div className="divide-y divide-border">{data.hosts.map(h=><article key={h.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="break-words font-medium text-sm">{h.name} {!h.active&&'(Nonaktif)'}</p><p className="text-xs text-muted-foreground">{h.chatId?'Chat ID: '+h.chatId:'Belum terhubung'} {h.linkedAt?' · '+time(h.linkedAt):''}</p></div><div className="flex flex-wrap gap-2">{h.chatId?<><Button size="sm" type="button" variant="outline" disabled={disabled} onClick={()=>{setManual(null);setEditing({hostId:h.id,preferences:{...h.preferences}})}}>Notifikasi</Button><Button size="sm" type="button" variant="outline" disabled={disabled} onClick={()=>{if(window.confirm('Putuskan Telegram '+h.name+'?'))void action({action:'disconnect',hostId:h.id},'Koneksi diputus.')}}>Putuskan</Button></>:<Button size="sm" type="button" variant="outline" disabled={disabled||!data.configured||!h.active} onClick={()=>{setEditing(null);setManual({hostId:h.id,chatId:'',url:''})}}>Verifikasi Chat ID</Button>}</div></article>)}</div>
   {!data.hosts.length&&<p className="text-sm text-muted-foreground">Belum ada host.</p>}
  </CardContent></Card>
  <Card><CardHeader><CardTitle>Riwayat pengiriman</CardTitle><CardDescription>100 pengiriman terakhir. Laporan harian yang gagal dapat dicoba kembali.</CardDescription></CardHeader><CardContent className="space-y-3">
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{Object.entries(statusLabels).map(([k,label])=><div key={k} className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">{label}</p><strong className="text-xl tabular-nums">{data.totals[k]??0}</strong></div>)}</div>
   <div className="divide-y divide-border">{data.history.map(h=><article key={h.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="break-words text-sm font-medium">{h.name} · {notificationLabels[h.kind]}</p><p className="text-xs text-muted-foreground">{time(h.sentAt??h.createdAt)} · {h.attempts} percobaan{h.kind==='daily'?' · '+h.subject:''}</p>{h.error&&<p className="text-xs text-destructive">{h.error}</p>}</div><div className="flex flex-wrap items-center gap-2"><Badge variant={h.status==='sent'?'success':h.status==='failed'?'destructive':'secondary'}>{statusLabels[h.status]||h.status}</Badge>{h.status==='failed'&&h.kind==='daily'&&<Button type="button" variant="outline" size="sm" disabled={disabled} onClick={()=>void action({action:'retry',id:h.id},'Masuk antrean ulang.')}>Coba lagi</Button>}</div></article>)}</div>
   {!data.history.length&&<p className="py-4 text-sm text-muted-foreground">Belum ada riwayat pengiriman.</p>}
  </CardContent></Card>
  </>}
 </section>;
}
