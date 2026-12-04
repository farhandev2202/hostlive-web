"use client";

import { useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

interface ProfileFormProps {
  initialName: string;
  displayName: string;
  onSubmit: (name: string) => Promise<void>;
}

export function ProfileForm({ initialName, displayName, onSubmit }: ProfileFormProps) {
  const [name, setName] = useState(initialName);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      await onSubmit(name);
      setSuccess('Nama berhasil diperbarui.');
    } catch {
      setError('Gagal memperbarui nama.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Informasi Akun</CardTitle>
        <CardDescription>Perbarui nama tampilan Anda di aplikasi.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {success && (
          <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3.5 py-2.5 text-sm text-success" role="alert">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive" role="alert">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="p-name" className="text-sm font-medium text-foreground">
              Nama
            </label>
            <Input
              id="p-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              maxLength={60}
            />
            <p className="text-xs text-muted-foreground">
              Perubahan nama tidak akan memperbarui nama pada sesi yang sudah berjalan.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="p-display" className="text-sm font-medium text-foreground">
              Nama Tampilan
            </label>
            <Input id="p-display" type="text" value={displayName} disabled />
            <p className="text-xs text-muted-foreground">
              Ini adalah nama tampilan saat ini. Ubah field di atas untuk mengganti.
            </p>
          </div>

          <Button type="submit" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Menyimpan...
              </>
            ) : (
              'Simpan Perubahan'
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
