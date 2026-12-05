"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Home, ChevronRight, UserPlus, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { createHost, updateHost, deleteHost } from '@/lib/api-service';
import { useRouter } from 'next/navigation';
import { useHosts } from '@/features/hosts/hooks/useHosts';
import { HostTable } from '@/features/hosts/components/HostTable';
import type { Host } from '@/features/hosts/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Pagination, usePagination } from '@/components/ui/pagination';

interface HostFormData {
  name: string;
  username: string;
  email: string;
  password: string;
  active: boolean;
  role: 'host' | 'admin' | 'owner';
}

const emptyCreate: HostFormData = { name: '', username: '', email: '', password: '', active: true, role: 'host' };

export default function AccountsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { hosts, loading, error: fetchError, refetch } = useHosts();
  const canBootstrapOwner = user?.role === 'admin' && !loading && !hosts.some(h=>h.role==='owner');
  const [search, setSearch] = useState('');
  const [accountStatus, setAccountStatus] = useState('all');
  const filtered = hosts.filter(h => [h.name,h.username,h.email].some(v => (v || '').toLowerCase().includes(search.trim().toLowerCase())) && (accountStatus === 'all' || (accountStatus === 'active' ? h.active && !h.archived : accountStatus === 'inactive' ? !h.active && !h.archived : accountStatus === 'archived' ? h.archived : h.role === accountStatus)));
  const hostsPager = usePagination(filtered, 10);
  useEffect(() => { hostsPager.setPage(1); }, [search, accountStatus]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createData, setCreateData] = useState<HostFormData>(emptyCreate);
  const [editTarget, setEditTarget] = useState<Host | null>(null);
  const [editData, setEditData] = useState<HostFormData>(emptyCreate);
  const ownerProfileOnly = user?.role === 'admin' && editTarget?.role === 'owner';

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
      return;
    }
    if (user && (user.role !== 'admin' && user.role !== 'owner')) {
      router.push('/host');
      return;
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (fetchError) setError(fetchError);
  }, [fetchError]);

  const handleCreate = async () => {
    setError(null);
    setSuccess(null);
    const res = await createHost({
      name: createData.name,
      username: createData.username,
      password: createData.password,
      email: createData.email || undefined,
      role: createData.role,
    });
    if (res.ok) {
      setSuccess(`Akun ${createData.name} berhasil dibuat.`);
      setShowCreateModal(false);
      setCreateData(emptyCreate);
      await refetch();
    } else {
      setError(res.err);
    }
  };

  const openEdit = (host: Host) => {
    if(host.role!=='host'&&host.role!=='admin'&&host.role!=='owner'){setError('Role tidak valid.');return;}
    if(user?.role !== 'admin' && user?.role !== 'owner') return;
    if(user.role === 'admin' && host.role !== 'host' && host.role !== 'owner' && host.id !== user.id) return;
    setError(null);
    setEditData({
      name: host.name,
      username: host.username || '',
      email: host.email || '',
      password: '',
      active: host.active,
      role: host.role,
    });
    setEditTarget(host);
  };

  const handleEdit = async () => {
    if (!editTarget) return;
    setError(null);
    setSuccess(null);
    const payload: Record<string, unknown> = ownerProfileOnly ? {name: editData.name, email: editData.email} : {
      name: editData.name,
      username: editData.username,
      email: editData.email,
      active: editData.active,
      role: editData.role,
    };
    if (editData.password) {
      if (ownerProfileOnly && !confirm('Reset password Owner? Semua sesi login Owner yang lama akan dicabut.')) return;
      payload.password = editData.password;
    }
    const res = await updateHost(editTarget.id, payload);
    if (res.ok) {
      setSuccess(`Akun ${editData.name} berhasil diperbarui.`);
      setEditTarget(null);
      await refetch();
    } else {
      setError(res.err);
    }
  };

  const handleToggleActive = async (host: Host) => {
    const res = await updateHost(host.id, { active: !host.active });
    if (res.ok) {
      setSuccess(`Status ${host.name} berhasil diubah.`);
      await refetch();
    } else {
      setError(res.err);
    }
  };

  const handleDelete = async (host: Host) => {
    if (!confirm(`Hapus atau arsipkan akun ${host.name}?`)) return;
    const res = await deleteHost(host.id);
    if (res.ok) {
      setSuccess(res.archived ? `Akun ${host.name} diarsipkan.` : `Akun ${host.name} dihapus permanen.`);
      await refetch();
    } else {
      setError(res.err);
    }
  };

  return (
    <div className="admin-page-stack space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <Link href="/dashboard" aria-label="Dashboard" className="-m-1 rounded p-1 hover:text-foreground">
              <Home className="h-3.5 w-3.5" />
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-medium text-foreground">Manajemen Akun</span>
          </div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Manajemen Akun</h1>
          <p className="text-sm text-muted-foreground">Tambah, ubah, aktifkan/nonaktifkan, atau arsipkan akun pengguna.</p>
        </div>

        <Button type="button" onClick={() => setShowCreateModal(true)}>
          <UserPlus className="mr-2 h-4 w-4" />
          Tambah Akun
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
        {[['Total akun',hosts.length],['Host aktif',hosts.filter(h=>h.role==='host'&&h.active&&!h.archived).length],['Admin',hosts.filter(h=>h.role==='admin'&&!h.archived).length],['Owner',hosts.filter(h=>h.role==='owner'&&!h.archived).length],['Nonaktif / arsip',hosts.filter(h=>!h.active||h.archived).length]].map(([label,value])=><Card key={label}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-2 font-mono text-xl font-semibold">{loading?'--':value}</p></CardContent></Card>)}
      </div>
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Daftar Akun</CardTitle>
          <Badge variant="secondary">{filtered.length} akun</Badge>
        </CardHeader>
        <CardContent className="p-0">
          <div className="flex flex-wrap gap-2 border-b border-border p-4"><Input aria-label="Cari akun" placeholder="Cari nama, username, email" value={search} onChange={e=>setSearch(e.target.value)} className="w-full sm:w-72" /><select aria-label="Filter akun" value={accountStatus} onChange={e=>setAccountStatus(e.target.value)} className="h-10 rounded-lg border border-input bg-background px-3 text-sm"><option value="all">Semua akun</option><option value="active">Aktif</option><option value="inactive">Nonaktif</option><option value="archived">Arsip</option><option value="host">Host</option><option value="admin">Admin</option><option value="owner">Owner</option></select><span className="self-center text-xs text-muted-foreground">Detail operasional tersedia di halaman Host Live.</span></div>
          <div className="overflow-x-auto">
            <HostTable accountMode
              hosts={hostsPager.pagedItems}
              loading={loading}
              canEdit={h=>user?.role==='owner'||(user?.role==='admin'&&(h.role==='host'||h.role==='owner'||h.id===user.id))}
              canChangeStatus={h=>h.role!=='owner'&&h.id!==user?.id&&(user?.role==='owner'||h.role==='host')}
              onEdit={openEdit}
              onToggleActive={handleToggleActive}
              onDelete={handleDelete}
            />
          </div>
          {!loading && (
            <Pagination
              page={hostsPager.page}
              pageSize={hostsPager.pageSize}
              totalItems={hostsPager.totalItems}
              totalPages={hostsPager.totalPages}
              onPageChange={hostsPager.setPage}
              onPageSizeChange={hostsPager.setPageSize}
            />
          )}
        </CardContent>
      </Card>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <Card className="w-full max-w-md shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Tambah Akun Baru</CardTitle>
              <button type="button" onClick={() => setShowCreateModal(false)} className="rounded-lg p-1 text-muted-foreground hover:bg-accent" aria-label="Tutup">
                <X className="h-5 w-5" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="create-name">Nama Lengkap</label>
                <Input id="create-name" name="name" value={createData.name} onChange={(e) => setCreateData({ ...createData, name: e.target.value })} placeholder="Contoh: Raka Pratama" />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="create-username">Username</label>
                <Input id="create-username" name="username" value={createData.username} onChange={(e) => setCreateData({ ...createData, username: e.target.value })} placeholder="Minimal 3 karakter" />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="create-email">Email (opsional)</label>
                <Input id="create-email" name="email" type="email" value={createData.email} onChange={(e) => setCreateData({ ...createData, email: e.target.value })} placeholder="host@example.com" />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="create-password">Password</label>
                <Input id="create-password" name="password" type="password" autoComplete="new-password" value={createData.password} onChange={(e) => setCreateData({ ...createData, password: e.target.value })} placeholder="Min. 12 karakter (huruf + angka)" />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="create-role">Role</label>
                <select
                  id="create-role"
                  name="role"
                  value={createData.role}
                  onChange={(e) => setCreateData({ ...createData, role: e.target.value as HostFormData['role'] })}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="host">Host</option>
                  <option value="admin">Admin</option>
                  <option value="owner" disabled={user?.role !== 'owner' && !canBootstrapOwner}>Owner</option>
                </select>
                <p className="text-xs text-muted-foreground">Host bertugas live, Admin mengelola operasional, Owner memantau bisnis. Admin dapat menambah Admin atau Host; Owner pertama dapat dibuat oleh Admin.</p>
              </div>
              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>Batal</Button>
                <Button type="button" onClick={handleCreate}>Simpan</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <Card className="w-full max-w-md shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>{ownerProfileOnly ? "Ubah Akun Owner" : "Ubah Akun"}</CardTitle>
              <button type="button" onClick={() => setEditTarget(null)} className="rounded-lg p-1 text-muted-foreground hover:bg-accent" aria-label="Tutup">
                <X className="h-5 w-5" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              {error && <p role="alert" className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="edit-name">Nama Lengkap</label>
                <Input id="edit-name" name="name" value={editData.name} onChange={(e) => setEditData({ ...editData, name: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="edit-username">Username</label>
                <Input disabled={ownerProfileOnly} id="edit-username" name="username" value={editData.username} onChange={(e) => setEditData({ ...editData, username: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="edit-email">Email</label>
                <Input id="edit-email" name="email" type="email" value={editData.email} onChange={(e) => setEditData({ ...editData, email: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="edit-password">Password Baru (opsional)</label>
                <Input id="edit-password" name="password" type="password" autoComplete="new-password" value={editData.password} onChange={(e) => setEditData({ ...editData, password: e.target.value })} placeholder="Kosongkan jika tidak diubah" />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="edit-role">Role</label>
                <select
                  id="edit-role"
                  name="role"
                  value={editData.role}
                  disabled={user?.role !== 'owner' || editTarget.role === 'owner'}
                  onChange={(e) => setEditData({ ...editData, role: e.target.value as HostFormData['role'] })}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="host">Host</option>
                  <option value="admin">Admin</option>
                  <option value="owner">Owner</option>
                </select>
                <p className="text-xs text-muted-foreground">{ownerProfileOnly ? "Admin dapat mengubah nama, email, dan password Owner. Username, role, status, dan 2FA tetap dilindungi." : "Mengubah role akan memaksa user login ulang."}</p>
              </div>
              <label className="flex items-center gap-2 text-sm font-medium text-foreground">
                <input
                  id="edit-active"
                  name="active"
                  type="checkbox"
                  disabled={editTarget.role==='owner'||editTarget.id===user?.id}
                  checked={editData.active}
                  onChange={(e) => setEditData({ ...editData, active: e.target.checked })}
                  className="h-4 w-4 rounded border-input text-primary focus:ring-ring"
                />
                <span>Akun Aktif</span>
              </label>
              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>Batal</Button>
                <Button type="button" onClick={handleEdit}>Simpan</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
