"use client";

import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ShieldCheck, ShieldOff, KeyRound, Copy, Check, Loader2, AlertTriangle } from 'lucide-react';
import {
  disableTwoFactor,
  enableTwoFactor,
  getTwoFactorStatus,
  setupTwoFactor,
} from '@/lib/api-service';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type SetupData = { secret: string; uri: string };

export default function SecurityPage() {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [recoveryRemaining, setRecoveryRemaining] = useState(0);
  const [setup, setSetup] = useState<SetupData | null>(null);
  const [code, setCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);

  const loadStatus = useCallback(async () => {
    const res = await getTwoFactorStatus();
    if (res.ok) {
      setEnabled(res.enabled);
      setRecoveryRemaining(res.recoveryRemaining);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const startSetup = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    const res = await setupTwoFactor();
    if (res.ok) {
      setSetup({ secret: res.secret, uri: res.uri });
      setRecoveryCodes(null);
    } else {
      setError(res.err);
    }
    setBusy(false);
  };

  const confirmEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await enableTwoFactor(code.trim());
    if (res.ok) {
      setRecoveryCodes(res.recoveryCodes);
      setRecoveryRemaining(res.recoveryRemaining);
      setEnabled(true);
      setSetup(null);
      setCode('');
      setNotice('2FA berhasil diaktifkan. Simpan kode pemulihan di tempat aman.');
    } else {
      setError(res.err);
    }
    setBusy(false);
  };

  const confirmDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const res = await disableTwoFactor(disableCode.trim());
    if (res.ok) {
      setEnabled(false);
      setRecoveryRemaining(0);
      setRecoveryCodes(null);
      setDisableCode('');
      setNotice('2FA dinonaktifkan.');
    } else {
      setError(res.err);
    }
    setBusy(false);
  };

  const copyCodes = async () => {
    if (!recoveryCodes) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Gagal menyalin. Salin manual kode di bawah.');
    }
  };

  const cancelSetup = () => {
    setSetup(null);
    setCode('');
    setError('');
  };

  return (
    <div className="admin-page-stack space-y-6">
      <div className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Akun</span>
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Keamanan</h1>
        <p className="text-sm text-muted-foreground">
          Lindungi akun pengelola dengan verifikasi dua langkah (TOTP).
        </p>
      </div>

      {error && (
        <div
          className="flex items-center gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
          role="alert"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2.5 rounded-lg border border-success/30 bg-success/10 px-3.5 py-2.5 text-sm text-success" role="status">
          <Check className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center justify-between gap-2 text-base">
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-signal" />
              Autentikasi Dua Faktor
            </span>
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            ) : enabled ? (
              <Badge variant="success">Aktif</Badge>
            ) : (
              <Badge variant="secondary">Belum aktif</Badge>
            )}
          </CardTitle>
          <CardDescription>
            Setelah aktif, login sebagai pengelola memerlukan kode 6 digit dari aplikasi
            authenticator (Google Authenticator, Authy, 1Password, dsb).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!loading && !enabled && !setup && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Disarankan untuk semua akun pengelola. Kamu akan mendapat 8 kode pemulihan
                sekali pakai saat aktivasi.
              </p>
              <Button onClick={startSetup} disabled={busy}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                Aktifkan 2FA
              </Button>
            </div>
          )}

          {setup && (
            <div className="space-y-4">
              <div className="grid gap-5 sm:grid-cols-[auto,1fr] sm:items-start">
                <div className="rounded-xl border border-border bg-white p-3">
                  <QRCodeSVG value={setup.uri} size={168} marginSize={0} />
                </div>
                <div className="space-y-2 text-sm">
                  <p className="font-medium text-foreground">1. Pindai QR dengan aplikasi authenticator</p>
                  <p className="text-muted-foreground">
                    Tidak bisa memindai? Masukkan kunci ini secara manual:
                  </p>
                  <code className="block break-all rounded-lg border border-border bg-muted/60 px-3 py-2 font-mono text-xs text-foreground">
                    {setup.secret}
                  </code>
                  <p className="font-medium text-foreground pt-1">2. Masukkan kode 6 digit untuk konfirmasi</p>
                </div>
              </div>

              <form onSubmit={confirmEnable} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="space-y-1.5">
                  <label htmlFor="totp-code" className="text-sm font-medium text-foreground">
                    Kode verifikasi
                  </label>
                  <Input
                    id="totp-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                    className="w-40 font-mono tracking-widest"
                    autoFocus
                  />
                </div>
                <Button type="submit" disabled={busy || code.length !== 6}>
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Konfirmasi &amp; aktifkan
                </Button>
                <Button type="button" variant="ghost" onClick={cancelSetup} disabled={busy}>
                  Batal
                </Button>
              </form>
            </div>
          )}

          {recoveryCodes && (
            <div className="space-y-3 rounded-xl border border-warning/40 bg-warning/5 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <KeyRound className="h-4 w-4 text-warning" />
                Kode pemulihan (tampil sekali)
              </div>
              <p className="text-xs text-muted-foreground">
                Simpan di tempat aman. Setiap kode hanya bisa dipakai sekali bila perangkat
                authenticator hilang.
              </p>
              <div className="grid grid-cols-2 gap-2 font-mono text-sm md:grid-cols-4">
                {recoveryCodes.map((rc) => (
                  <span key={rc} className="rounded-md border border-border bg-card px-2 py-1.5 text-center">
                    {rc}
                  </span>
                ))}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={copyCodes}>
                {copied ? <Check className="mr-2 h-3.5 w-3.5" /> : <Copy className="mr-2 h-3.5 w-3.5" />}
                {copied ? 'Tersalin' : 'Salin semua'}
              </Button>
            </div>
          )}

          {!loading && enabled && (
            <div className="space-y-4 border-t border-border pt-4">
              <p className="text-sm text-muted-foreground">
                Kode pemulihan tersisa: <strong className="text-foreground">{recoveryRemaining}</strong>
              </p>
              <form onSubmit={confirmDisable} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="space-y-1.5">
                  <label htmlFor="disable-code" className="text-sm font-medium text-foreground">
                    Matikan 2FA — masukkan kode
                  </label>
                  <Input
                    id="disable-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456 atau ABCDE-12345"
                    value={disableCode}
                    onChange={(e) => setDisableCode(e.target.value)}
                    className="w-56 font-mono tracking-wider"
                  />
                </div>
                <Button type="submit" variant="destructive" disabled={busy || !disableCode.trim()}>
                  {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldOff className="mr-2 h-4 w-4" />}
                  Matikan 2FA
                </Button>
              </form>
            </div>
          )}
        </CardContent>
      </Card>

        <Card className="h-max">
          <CardHeader className="pb-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Kebijakan</span>
            <CardTitle className="mt-1.5 text-base">Perlindungan akun</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              'Password minimal 12 karakter, wajib huruf dan angka.',
              'Sesi berakhir otomatis setelah 8 jam tidak dipakai.',
              'Token sesi disimpan sebagai hash, bukan teks asli.',
              'Login dibatasi 5 percobaan per 15 menit.',
              'Setiap perubahan data tercatat di audit log.',
            ].map((item) => (
              <div key={item} className="flex items-start gap-2.5 text-xs leading-relaxed text-muted-foreground">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                <span>{item}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
