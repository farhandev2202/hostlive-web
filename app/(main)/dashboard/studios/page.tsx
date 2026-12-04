"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Home, ChevronRight, Plus, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { createStudio, updateStudio, getHosts } from '@/lib/api-service';
import { useRouter } from 'next/navigation';
import { useStudios } from '@/features/studios/hooks/useStudios';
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
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editTarget, setEditTarget] = useState<Studio | null>(null);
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
    if (user && user.role !== 'admin') {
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
    resetForm();
    const maxOrder = studios.reduce((m, s) => Math.max(m, s.sortOrder), 0);
    setFormData((f) => ({ ...f, sortOrder: maxOrder + 1 }));
    setShowCreateModal(true);
  };

  const openEdit = (studio: Studio) => {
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

  const handleCreate = async () => {
    setError(null);
    setSuccess(null);
    const res = await createStudio({
      name: formData.name,
      openHour: formData.openHour,
      closeHour: formData.closeHour,
      dates24h: parseDates(formData.dates24h),
      allowedHostIds: formData.allowedHostIds.length > 0 ? formData.allowedHostIds : null,
    });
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
    const res = await updateStudio(editTarget.id, {
      name: formData.name,
      openHour: formData.openHour,
      closeHour: formData.closeHour,
      dates24h: parseDates(formData.dates24h),
      allowedHostIds: formData.allowedHostIds.length > 0 ? formData.allowedHostIds : null,
      active: formData.active,
      order: formData.sortOrder,
    });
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

  const isModalOpen = showCreateModal || !!editTarget;

  return (
    <div className="space-y-6">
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
          <p className="text-sm text-muted-foreground">Atur ruang studio, jam operasional, jadwal 24 jam, dan izin host.</p>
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

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Daftar Studio</CardTitle>
          <Badge variant="secondary">{studios.length} studio</Badge>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <StudioTable
              studios={studios}
              loading={loading}
              onEdit={openEdit}
            />
          </div>
        </CardContent>
      </Card>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <Card className="max-h-[90vh] w-full max-w-lg overflow-y-auto shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>{editTarget ? 'Ubah Studio' : 'Tambah Studio Baru'}</CardTitle>
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(false);
                  setEditTarget(null);
                }}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="studio-name">Nama Studio</label>
                <Input
                  id="studio-name"
                  name="name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Contoh: Elektronik"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground" htmlFor="studio-open">Jam Buka (0-23)</label>
                  <Input
                    id="studio-open"
                    name="openHour"
                    type="number"
                    min={0}
                    max={23}
                    value={formData.openHour}
                    onChange={(e) => setFormData({ ...formData, openHour: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground" htmlFor="studio-close">Jam Tutup (1-24)</label>
                  <Input
                    id="studio-close"
                    name="closeHour"
                    type="number"
                    min={1}
                    max={24}
                    value={formData.closeHour}
                    onChange={(e) => setFormData({ ...formData, closeHour: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="studio-dates">Tanggal 24 Jam (pisahkan koma)</label>
                <Input
                  id="studio-dates"
                  name="dates24h"
                  value={formData.dates24h}
                  onChange={(e) => setFormData({ ...formData, dates24h: e.target.value })}
                  placeholder="2026-11-11, 2026-12-12"
                />
              </div>

              <div className="space-y-2">
                <span className="text-sm font-medium text-foreground">
                  Host yang Diizinkan (kosongkan = semua host boleh)
                </span>
                <div className="grid max-h-40 grid-cols-2 gap-2 overflow-y-auto rounded-lg border border-border p-3">
                  {hosts.map((h) => (
                    <label key={h.id} className="flex items-center gap-2 text-sm text-foreground">
                      <input
                        id={`studio-allowed-${h.id}`}
                        name="allowedHostIds"
                        type="checkbox"
                        checked={formData.allowedHostIds.includes(h.id)}
                        onChange={() => toggleAllowedHost(h.id)}
                        className="h-4 w-4 rounded border-input text-primary focus:ring-ring"
                      />
                      <span className="truncate">{h.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              {editTarget && (
                <label className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={formData.active}
                    onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
                    className="h-4 w-4 rounded border-input text-primary focus:ring-ring"
                  />
                  <span>Studio Aktif</span>
                </label>
              )}

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setShowCreateModal(false);
                    setEditTarget(null);
                  }}
                >
                  Batal
                </Button>
                <Button type="button" onClick={editTarget ? handleEdit : handleCreate}>
                  Simpan
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
