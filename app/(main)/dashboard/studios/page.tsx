"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Home, ChevronRight, Plus, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { createStudio, updateStudio, getHosts,fetchApi } from '@/lib/api-service';
import { useRouter } from 'next/navigation';
import { useStudios } from '@/features/studios/hooks/useStudios';
import {CampaignEditor} from '@/components/CampaignEditor';
import { StudioWorkOptions } from '@/components/StudioWorkOptions';
import { StudioRulesEditor } from '@/components/StudioRulesEditor';
import {StudioDialog} from '@/components/StudioDialog';
import {changeDateList} from '@/lib/studio-form-ui';
import {hhmm,fmtDate} from '@/lib/time';
import {defaultStudioConfig,type StudioConfig} from '@/lib/studio-config';
import { StudioTable } from '@/features/studios/components/StudioTable';
import type { Studio } from '@/features/studios/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface Host {
  id: string;
  name: string;
  role: string;
  active: boolean;
  archived: boolean;
}

export default function StudiosPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { studios, loading, error: fetchError, refetch } = useStudios();
  const [hosts, setHosts] = useState<Host[]>([]);
  const [search, setSearch] = useState('');
  const [studioStatus, setStudioStatus] = useState('all');
  const filtered = studios.filter(s => s.name.toLowerCase().includes(search.trim().toLowerCase()) && (studioStatus==='archived'?!!s.archived:!s.archived&&(studioStatus==='all'||(studioStatus==='active'?s.active:!s.active))));
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editTarget, setEditTarget] = useState<Studio | null>(null);
  const [config,setConfig]=useState<StudioConfig>(defaultStudioConfig);
  const [campaignStudio,setCampaignStudio]=useState<Studio|null>(null);
  const [workStudio,setWorkStudio]=useState<Studio|null>(null);
  const [saving,setSaving]=useState(false);
  const [restrictHosts,setRestrictHosts]=useState(false);
  const [specialDate,setSpecialDate]=useState('');
  const [formData, setFormData] = useState({
    id: '',
    name: '',
    openHour: 6,
    closeHour: 22,
    dates24h: '',
    allowedHostIds: [] as string[],
    active: true,
    sortOrder: 1,
  });

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
      return;
    }
    if (user && (user.role !== 'admin')) {
      router.push('/host');
      return;
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (fetchError) setError(fetchError);
  }, [fetchError]);

  useEffect(() => {
    const loadHosts = async () => {
      try {
        const res = await getHosts();
        if (res.ok) {
          setHosts(res.hosts.filter((h: Host) => h.role === 'host'));
        }
      } catch {
        // silent
      }
    };
    if (user) loadHosts();
  }, [user]);

  const resetForm = () => {
    setFormData({
      id: '',
      name: '',
      openHour: 6,
      closeHour: 22,
      dates24h: '',
      allowedHostIds: [],
      active: true,
      sortOrder: 1,
    });
  };

  const openCreate = () => {
    resetForm();setError(null);setRestrictHosts(false);setSpecialDate('');
    setConfig(defaultStudioConfig());
    const maxOrder = studios.reduce((m, s) => Math.max(m, s.sortOrder), 0);
    setFormData((f) => ({ ...f, sortOrder: maxOrder + 1 }));
    setShowCreateModal(true);
  };

  const openEdit = (studio: Studio) => {
    setError(null);setRestrictHosts(studio.allowedHostIds!==null);setSpecialDate('');
    setConfig(studio.config??defaultStudioConfig());
    setFormData({
      id: studio.id,
      name: studio.name,
      openHour: studio.openHour,
      closeHour: studio.closeHour,
      dates24h: studio.dates24h.join(', '),
      allowedHostIds: studio.allowedHostIds || [],
      active: studio.active,
      sortOrder: studio.sortOrder,
    });
    setEditTarget(studio);
  };

  const parseDates = (raw: string): string[] =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const validateForm=()=>{if(formData.name.trim().length<2||formData.name.trim().length>40){setError('Nama studio harus 2–40 karakter.');return false}if(formData.openHour>=formData.closeHour){setError('Jam tutup harus setelah jam buka.');return false}if(restrictHosts&&!formData.allowedHostIds.length){setError('Pilih minimal satu host, atau pilih Semua host.');return false}return true};
  const handleCreate = async () => {
    setError(null);
    setSuccess(null);
    if(saving||!validateForm())return;setSaving(true);
    const res = await createStudio({
      config,
      name: formData.name,
      openHour: formData.openHour,
      closeHour: formData.closeHour,
      dates24h: parseDates(formData.dates24h),
      allowedHostIds: restrictHosts ? formData.allowedHostIds : null,
    });
    setSaving(false);
    if (res.ok) {
      setSuccess(`Studio ${formData.name} berhasil dibuat.`);
      setShowCreateModal(false);
      setWorkStudio({id:res.id,name:formData.name.trim(),openHour:formData.openHour,closeHour:formData.closeHour,allowedHostIds:restrictHosts?formData.allowedHostIds:null,dates24h:parseDates(formData.dates24h),active:true,sortOrder:formData.sortOrder,config});
      await refetch();
    } else {
      setError(res.err);
    }
  };

  const handleEdit = async () => {
    if (!editTarget) return;
    setError(null);
    setSuccess(null);
    if(saving||!validateForm())return;setSaving(true);
    const res = await updateStudio(editTarget.id, {
      config,
      name: formData.name,
      openHour: formData.openHour,
      closeHour: formData.closeHour,
      dates24h: parseDates(formData.dates24h),
      allowedHostIds: restrictHosts ? formData.allowedHostIds : null,
      active: formData.active,
      order: formData.sortOrder,
    });
    setSaving(false);
    if (res.ok) {
      setSuccess(`Studio ${formData.name} berhasil diperbarui.`);
      setEditTarget(null);
      await refetch();
    } else {
      setError(res.err);
    }
  };

  const handleToggleActive = async (studio: Studio) => {
    setError(null);
    setSuccess(null);
    const res = await updateStudio(studio.id, { active: !studio.active });
    if (res.ok) {
      setSuccess(`Status studio ${studio.name} berhasil diubah.`);
      await refetch();
    } else {
      setError(res.err);
    }
  };

  const toggleAllowedHost = (hostId: string) => {
    setFormData((f) => ({
      ...f,
      allowedHostIds: f.allowedHostIds.includes(hostId)
        ? f.allowedHostIds.filter((id) => id !== hostId)
        : [...f.allowedHostIds, hostId],
    }));
  };

  const manageStudio=async(s:Studio,action:'archive'|'restore'|'delete')=>{if(saving)return;let confirmation:string|null=null;if(action==='delete'){confirmation=window.prompt('Hapus permanen hanya untuk studio tanpa riwayat. Ketik nama studio: '+s.name);if(confirmation===null)return;if(confirmation!==s.name){setError('Nama konfirmasi tidak cocok.');return;}}else if(!window.confirm(action==='archive'?'Arsipkan '+s.name+'? Riwayat tetap tersimpan.':'Pulihkan '+s.name+' sebagai studio nonaktif?'))return;setSaving(true);setError(null);setSuccess(null);try{const res=action==='delete'?await fetchApi('/api/studios/'+encodeURIComponent(s.id),{method:'DELETE',body:JSON.stringify({confirmation})}):await updateStudio(s.id,{action});if(!res.ok){setError(res.err);return;}setSuccess(action==='delete'?'Studio berhasil dihapus.':action==='archive'?'Studio berhasil diarsipkan.':'Studio dipulihkan sebagai nonaktif.');await refetch();}finally{setSaving(false)}};
  const isModalOpen = showCreateModal || !!editTarget;

  return (
    <div className="admin-page-stack space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <Link href="/dashboard" aria-label="Dashboard" className="-m-1 rounded p-1 hover:text-foreground">
              <Home className="h-3.5 w-3.5" />
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-medium text-foreground">Studio</span>
          </div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Manajemen Studio</h1>
          <p className="text-sm text-muted-foreground">Atur studio, jam kerja dan campaign.</p>
        </div>

        <Button type="button" onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />
          Tambah Studio
        </Button>
      </div>

      {success && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success" role="status">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
          <button type="button" onClick={() => setSuccess(null)} className="rounded p-1 hover:bg-success/15" aria-label="Tutup">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="rounded p-1 hover:bg-destructive/15" aria-label="Tutup">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="admin-metric-grid grid gap-3">
        {[['Total studio',studios.length],['Studio aktif',studios.filter(s=>s.active).length],['Nonaktif',studios.filter(s=>!s.active&&!s.archived).length],['Diarsipkan',studios.filter(s=>s.archived).length]].map(([label,value])=><Card key={label}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-2 font-mono text-xl font-semibold">{loading?'--':value}</p></CardContent></Card>)}
      </div>
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Daftar Studio</CardTitle>
          <Badge variant="secondary">{filtered.length} studio</Badge>
        </CardHeader>
        <CardContent className="p-0">
          <div className="flex flex-wrap gap-2 border-b border-border p-4"><Input aria-label="Cari studio" placeholder="Cari studio" value={search} onChange={e=>setSearch(e.target.value)} className="w-full sm:w-64" /><select aria-label="Filter studio" value={studioStatus} onChange={e=>setStudioStatus(e.target.value)} className="h-10 rounded-lg border border-input bg-background px-3 text-sm"><option value="all">Semua studio</option><option value="active">Aktif</option><option value="inactive">Nonaktif</option><option value="archived">Diarsipkan</option></select><span className="self-center text-xs text-muted-foreground">Klik nama untuk melihat detail.</span></div>
          <div className="overflow-x-auto">
            <StudioTable
              studios={filtered}
              loading={loading}
              onEdit={openEdit} onManage={manageStudio} onCampaign={setCampaignStudio} onWorkOptions={setWorkStudio} busy={saving}
            />
          </div>
        </CardContent>
      </Card>

      {workStudio&&<StudioWorkOptions key={workStudio.id} studio={workStudio} onClose={()=>setWorkStudio(null)} onSaved={refetch}/> }

      {campaignStudio&&<CampaignEditor studio={campaignStudio} onClose={()=>setCampaignStudio(null)} onSaved={refetch}/>}
      {isModalOpen&&<StudioDialog title={editTarget?'Edit studio — '+editTarget.name:'Tambah studio'} description={editTarget?'Ubah pengaturan dasar dan akses host.':'Isi pengaturan dasar, lalu atur pilihan jam kerja jika diperlukan.'} busy={saving} onClose={()=>{setShowCreateModal(false);setEditTarget(null);setError(null)}} footer={<><Button type="button" variant="outline" disabled={saving} onClick={()=>{setShowCreateModal(false);setEditTarget(null);setError(null)}}>Batal</Button><Button type="submit" form="studio-basic-form" disabled={saving}>{saving?'Menyimpan...':editTarget?'Simpan perubahan':'Simpan studio'}</Button></>}>
       <form id="studio-basic-form" className="space-y-5" onSubmit={e=>{e.preventDefault();void (editTarget?handleEdit():handleCreate())}}>
        {error&&<p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        <Input id="studio-name" label="Nama studio" required minLength={2} maxLength={40} value={formData.name} disabled={saving} placeholder="Contoh: Elektronik" onChange={e=>setFormData(f=>({...f,name:e.target.value}))}/>
        <fieldset className="space-y-2"><legend className="text-sm font-semibold">Jam operasional dasar (WIB)</legend><div className="grid grid-cols-2 gap-3">
         <label className="space-y-1 text-sm"><span>Jam buka</span><select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={formData.openHour} disabled={saving} onChange={e=>setFormData(f=>({...f,openHour:Number(e.target.value)}))}>{Array.from({length:24},(_,h)=><option value={h} key={h}>{hhmm(h*60)}</option>)}</select></label>
         <label className="space-y-1 text-sm"><span>Jam tutup</span><select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={formData.closeHour} disabled={saving} onChange={e=>setFormData(f=>({...f,closeHour:Number(e.target.value)}))}>{Array.from({length:24},(_,i)=>i+1).map(h=><option value={h} key={h}>{hhmm(h*60)}</option>)}</select></label>
        </div><p className="text-xs text-muted-foreground">Aturan dasar dipakai jika belum ada opsi jam kerja dan saat campaign.</p></fieldset>
        <fieldset className="space-y-2"><legend className="text-sm font-semibold">Siapa yang boleh live?</legend><div className="flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-2"><input type="radio" name="host-access" checked={!restrictHosts} disabled={saving} onChange={()=>setRestrictHosts(false)}/> Semua host</label><label className="flex items-center gap-2"><input type="radio" name="host-access" checked={restrictHosts} disabled={saving} onChange={()=>setRestrictHosts(true)}/> Host pilihan</label></div>
         {restrictHosts&&<div className="grid max-h-40 grid-cols-1 gap-2 overflow-y-auto rounded-md border border-border p-3 sm:grid-cols-2">{hosts.filter(h=>h.active&&!h.archived||formData.allowedHostIds.includes(h.id)).map(h=><label key={h.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={formData.allowedHostIds.includes(h.id)} disabled={saving} onChange={()=>toggleAllowedHost(h.id)}/><span>{h.name}{!h.active||h.archived?' (Nonaktif)':''}</span></label>)}{formData.allowedHostIds.filter(id=>!hosts.some(h=>h.id===id)).map(id=><label key={id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked disabled={saving} onChange={()=>toggleAllowedHost(id)}/> Host lama</label>)}{!hosts.length&&!formData.allowedHostIds.length&&<p className="text-xs text-muted-foreground">Belum ada host.</p>}</div>}
         <p className="text-xs text-muted-foreground">Izin backup diatur terpisah di pengaturan lanjutan.</p>
        </fieldset>
        {editTarget&&<label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={formData.active} disabled={saving} onChange={e=>setFormData(f=>({...f,active:e.target.checked}))}/> Studio aktif</label>}
        <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-medium">Tanggal khusus 24 jam {parseDates(formData.dates24h).length?'('+parseDates(formData.dates24h).length+')':''}</summary><div className="mt-3 space-y-2"><div className="flex flex-wrap items-end gap-2"><div className="min-w-0 flex-1"><Input label="Pilih tanggal" type="date" value={specialDate} disabled={saving} onChange={e=>setSpecialDate(e.target.value)}/></div><Button type="button" variant="outline" disabled={saving||!specialDate} onClick={()=>{setFormData(f=>({...f,dates24h:changeDateList(f.dates24h,specialDate,'add')}));setSpecialDate('')}}>Tambah</Button></div><div className="flex flex-wrap gap-2">{parseDates(formData.dates24h).map(date=><Button key={date} type="button" size="sm" variant="outline" disabled={saving} aria-label={'Hapus tanggal '+fmtDate(date)} onClick={()=>setFormData(f=>({...f,dates24h:changeDateList(f.dates24h,date,'remove')}))}>{fmtDate(date)} <X className="size-3"/></Button>)}</div><p className="text-xs text-muted-foreground">Untuk satu hari penuh. Gunakan Campaign jika waktu mulai dan selesai berbeda.</p></div></details>
        <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-medium">Pengaturan lanjutan · sesi & backup</summary><div className="mt-3"><StudioRulesEditor config={config} onChange={setConfig} hosts={hosts} open={formData.openHour} close={formData.closeHour} allowed={restrictHosts?formData.allowedHostIds:[]}/></div></details>
        {editTarget&&<p className="text-xs text-muted-foreground">Opsi jam kerja khusus dan campaign dapat diatur dari daftar studio.</p>}
       </form>
      </StudioDialog>}
    </div>
  );
}
