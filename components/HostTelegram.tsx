'use client';
import {useEffect,useRef,useState} from 'react';
import {Send} from 'lucide-react';
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {fetchApi} from '@/lib/api-service';
import {defaultPreferences,notificationLabels,type Preferences} from '@/lib/telegram-host';
type Data={configured:boolean;enabled:boolean;username:string|null;chatId:string|null;preferences:Preferences};
const endpoint='/api/host/telegram';
export function HostTelegram(){
 const [data,setData]=useState<Data|null>(null),[prefs,setPrefs]=useState(defaultPreferences),[url,setUrl]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const pending=useRef(false);
 async function refresh(){
  const result=await fetchApi<Data>(endpoint,{cache:'no-store'});
  if(result.ok){setData(result);setPrefs(result.preferences);if(result.chatId)setUrl('')}else setError(result.err);
 }
 useEffect(()=>{void refresh();const handler=()=>{if(document.visibilityState==='visible')void refresh()};document.addEventListener('visibilitychange',handler);return()=>document.removeEventListener('visibilitychange',handler)},[]);
 async function action(payload:Record<string,unknown>){
  if(pending.current)return;pending.current=true;setBusy(true);setError('');setMessage('');
  try{const result=await fetchApi<{url?:string}>(endpoint,{method:'POST',body:JSON.stringify(payload)});
   if(!result.ok){setError(result.err);return}
   if(result.url){setUrl(result.url);setMessage('Buka tautan dan tekan Start di Telegram. Tautan berlaku 10 menit.')}
   else{setUrl('');setMessage('Pengaturan Telegram diperbarui.');await refresh()}
  }finally{pending.current=false;setBusy(false)}
 }
 return <Card><CardHeader><CardTitle className="flex items-center gap-2"><Send className="size-4" aria-hidden="true"/> Telegram saya</CardTitle><CardDescription>Pengingat stop live, overtime, viewers dan hasil harian LIVE pribadi.</CardDescription></CardHeader><CardContent className="space-y-3">
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{message&&<p role="status" className="text-sm text-success">{message}</p>}
  {!data?<p className="text-sm text-muted-foreground">Koneksi belum tersedia. <Button size="sm" variant="outline" onClick={()=>void refresh()}>Muat ulang</Button></p>:<>
   <p className="text-sm font-medium">{data.chatId?'Terhubung':'Belum terhubung'}{data.username?' · @'+data.username:''}</p>
   {data.chatId&&<p className="text-xs text-muted-foreground">Chat ID: {data.chatId}</p>}
   {!data.configured&&<p className="text-sm text-muted-foreground">Bot belum dikonfigurasi Admin.</p>}
   {data.configured&&!data.enabled&&<p className="text-xs text-muted-foreground">Pengiriman notifikasi sedang dinonaktifkan Admin.</p>}
   {!data.chatId&&<div className="flex flex-wrap items-center gap-2"><Button disabled={busy||!data.configured} onClick={()=>void action({action:'pair'})}>Hubungkan Telegram</Button><Button variant="outline" disabled={busy} onClick={()=>void refresh()}>Cek status</Button></div>}
   {url&&<a className="inline-block break-words font-medium text-sm underline underline-offset-4" href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Buka bot Telegram & tekan Start</a>}
   {data.chatId&&<><div className="space-y-2">{(Object.keys(notificationLabels) as (keyof Preferences)[]).map(k=><label className="flex gap-2 items-center text-sm" key={k}><input type="checkbox" checked={prefs[k]} disabled={busy} onChange={e=>setPrefs(p=>({...p,[k]:e.target.checked}))}/>{notificationLabels[k]}</label>)}</div><div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>void action({action:'preferences',preferences:prefs})}>Simpan notifikasi</Button><Button variant="outline" disabled={busy} onClick={()=>{if(window.confirm('Putuskan koneksi Telegram Anda?'))void action({action:'disconnect'})}}>Putuskan</Button></div></>}
  </>}
 </CardContent></Card>
}
