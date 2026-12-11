"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Home, ChevronRight, Plus, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { createStudio, updateStudio, getHosts,fetchApi } from '@/lib/api-service';
import { useRouter } from 'next/navigation';
import { useStudios } from '@/features/studios/hooks/useStudios';
import {StudioDialog} from '@/components/StudioDialog';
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
  const [saving,setSaving]=useState(false);
  const [restrictHosts,setRestrictHosts]=useState(false);
  const [formData, setFormData] = useState({
    id: '',
    name: '',
    allowedHostIds: [] as string[],
    active: true,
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
      allowedHostIds: [],
      active: true,
    });
  };

  const openCreate = () => {
    resetForm();setError(null);setRestrictHosts(false);
    setShowCreateModal(true);
  };

  const openEdit = (studio: Studio) => {
    setError(null);setRestrictHosts(studio.allowedHostIds!==null);
    setFormData({
      id: studio.id,
      name: studio.name,
      allowedHostIds: studio.allowedHostIds || [],
      active: studio.active,
    });
    setEditTarget(studio);
  };

  const validateForm=()=>{if(formData.name.trim().length<2||formData.name.trim().length>40){setError('Nama studio harus 2–40 karakter.');return false}if(restrictHosts&&!formData.allowedHostIds.length){setError('Pilih minimal satu host, atau pilih Semua host.');return false}return true};
  const handleCreate = async () => {
    setError(null);
    setSuccess(null);
    if(saving||!validateForm())return;setSaving(true);
    const res = await createStudio({
      openHour: 0,
      closeHour: 24,
      name: formData.name,
      allowedHostIds: restrictHosts ? formData.allowedHostIds : null,
    });
    setSaving(false);
    if (res.ok) {
      setSuccess(`Studio ${formData.name} berhasil dibuat.`);
      setShowCreateModal(false);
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
      name: formData.name,
      allowedHostIds: restrictHosts ? formData.allowedHostIds : null,
      active: formData.active,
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
          <p className="text-sm text-muted-foreground">Kelola studio 24 jam, akses host, dan status studio.</p>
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
              onEdit={openEdit} onManage={manageStudio} busy={saving}
            />
          </div>
        </CardContent>
      </Card>


      {isModalOpen&&<StudioDialog title={editTarget?'Edit studio — '+editTarget.name:'Tambah studio'} description={editTarget?'Ubah pengaturan dasar dan akses host.':'Studio aktif tersedia 24 jam. Host memilih durasi saat mulai live.'} busy={saving} onClose={()=>{setShowCreateModal(false);setEditTarget(null);setError(null)}} footer={<><Button type="button" variant="outline" disabled={saving} onClick={()=>{setShowCreateModal(false);setEditTarget(null);setError(null)}}>Batal</Button><Button type="submit" form="studio-basic-form" disabled={saving}>{saving?'Menyimpan...':editTarget?'Simpan perubahan':'Simpan studio'}</Button></>}>
       <form id="studio-basic-form" className="space-y-5" onSubmit={e=>{e.preventDefault();void (editTarget?handleEdit():handleCreate())}}>
        {error&&<p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        <Input id="studio-name" label="Nama studio" required minLength={2} maxLength={40} value={formData.name} disabled={saving} placeholder="Contoh: Elektronik" onChange={e=>setFormData(f=>({...f,name:e.target.value}))}/>
        <fieldset className="space-y-2"><legend className="text-sm font-semibold">Siapa yang boleh live?</legend><div className="flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-2"><input type="radio" name="host-access" checked={!restrictHosts} disabled={saving} onChange={()=>setRestrictHosts(false)}/> Semua host</label><label className="flex items-center gap-2"><input type="radio" name="host-access" checked={restrictHosts} disabled={saving} onChange={()=>setRestrictHosts(true)}/> Host pilihan</label></div>
         {restrictHosts&&<div className="grid max-h-40 grid-cols-1 gap-2 overflow-y-auto rounded-md border border-border p-3 sm:grid-cols-2">{hosts.filter(h=>h.active&&!h.archived||formData.allowedHostIds.includes(h.id)).map(h=><label key={h.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={formData.allowedHostIds.includes(h.id)} disabled={saving} onChange={()=>toggleAllowedHost(h.id)}/><span>{h.name}{!h.active||h.archived?' (Nonaktif)':''}</span></label>)}{formData.allowedHostIds.filter(id=>!hosts.some(h=>h.id===id)).map(id=><label key={id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked disabled={saving} onChange={()=>toggleAllowedHost(id)}/> Host lama</label>)}{!hosts.length&&!formData.allowedHostIds.length&&<p className="text-xs text-muted-foreground">Belum ada host.</p>}</div>}
        </fieldset>
        {editTarget&&<label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={formData.active} disabled={saving} onChange={e=>setFormData(f=>({...f,active:e.target.checked}))}/> Studio aktif</label>}
       </form>
      </StudioDialog>}
    </div>
  );
}
