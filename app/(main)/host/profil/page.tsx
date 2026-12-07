"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Home, ChevronRight, Lock, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { updateHost } from '@/lib/api-service';
import { useRouter } from 'next/navigation';
import { AvatarEditor } from '@/components/HostAvatar';
import { HostTelegram } from '@/components/HostTelegram';
import { ProfileForm } from '@/features/host-profile/components/ProfileForm';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export default function ProfilPage() {
  const { user, loading: authLoading, refresh } = useAuth();
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [pwSuccess, setPwSuccess] = useState('');
  const [pwError, setPwError] = useState('');

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router]);

  const handleSubmit = async (name: string) => {
    if (!user) return;
    const res = await updateHost(user.id, { name });
    if (res.ok) {
      await refresh();
    } else {
      throw new Error(res.err);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setPwError('');
    setPwSuccess('');

    if (newPassword.length < 8) {
      setPwError('Password baru minimal 12 karakter (huruf + angka).');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Konfirmasi password tidak cocok.');
      return;
    }

    setPwLoading(true);
    try {
      const res = await updateHost(user.id, {
        currentPassword,
        password: newPassword,
      });
      if (res.ok) {
        setPwSuccess('Password berhasil diperbarui.');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setPwError(res.err);
      }
    } catch {
      setPwError('Terjadi kesalahan jaringan.');
    } finally {
      setPwLoading(false);
    }
  };

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          <Link href="/host" aria-label="Beranda" className="-m-1 rounded p-1 hover:text-foreground">
            <Home className="h-3.5 w-3.5" />
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-medium text-foreground">Profil</span>
        </div>
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Profil Saya</h1>
        <p className="text-sm text-muted-foreground">Kelola informasi nama tampilan dan keamanan password akun Anda.</p>
      </div>

      <AvatarEditor/>
      <HostTelegram/>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ProfileForm
          initialName={user.name}
          displayName={user.name}
          onSubmit={handleSubmit}
        />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-primary" />
              Ubah Password
            </CardTitle>
            <CardDescription>Gunakan minimal 12 karakter dengan kombinasi huruf dan angka.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {pwSuccess && (
              <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3.5 py-2.5 text-sm text-success" role="alert">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{pwSuccess}</span>
              </div>
            )}
            {pwError && (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive" role="alert">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{pwError}</span>
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="pw-current" className="text-sm font-medium text-foreground">
                  Password Lama
                </label>
                <Input
                  id="pw-current"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pw-new" className="text-sm font-medium text-foreground">
                  Password Baru
                </label>
                <Input
                  id="pw-new"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={8}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pw-confirm" className="text-sm font-medium text-foreground">
                  Konfirmasi Password Baru
                </label>
                <Input
                  id="pw-confirm"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={8}
                  required
                />
              </div>

              <Button type="submit" disabled={pwLoading}>
                {pwLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Menyimpan...
                  </>
                ) : (
                  'Simpan Password'
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
