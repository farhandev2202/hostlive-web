"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Radio, Lock, User as UserIcon, AlertCircle, Loader2, ShieldCheck, KeyRound } from 'lucide-react';
import { login, submitTwoFactor } from '@/lib/api-service';
import { useAuth } from '@/components/providers/AuthProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const SLOT_MOTIF = Array.from({ length: 16 }, (_, i) => 6 + i);

export default function LoginPage() {
  const router = useRouter();
  const { refresh } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const goByRole = (role?: string) => {
    if (role === 'owner') router.push('/dashboard/owner');
    else if (role === 'admin') router.push('/dashboard');
    else router.push('/host');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await login(username, password);

      if (!res.ok) {
        setError(res.err);
      } else if (res.need2fa && res.challenge) {
        setChallenge(res.challenge);
        setCode('');
      } else {
        await refresh();
        goByRole(res.user?.role);
      }
    } catch {
      setError('Terjadi kesalahan jaringan.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    setError('');
    setLoading(true);

    try {
      const res = await submitTwoFactor(challenge, code);
      if (!res.ok) {
        setError(res.err);
      } else {
        await refresh();
        goByRole(res.user?.role);
      }
    } catch {
      setError('Terjadi kesalahan jaringan.');
    } finally {
      setLoading(false);
    }
  };

  const backToCredentials = () => {
    setChallenge(null);
    setCode('');
    setError('');
    setPassword('');
  };

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[minmax(0,400px)_1fr]">
      {/* Brand panel — motif papan slot, bukan gradient dekoratif */}
      <aside className="relative hidden flex-col justify-between border-r border-sidebar-border bg-sidebar p-10 lg:flex">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-signal text-white">
            <Radio className="h-5 w-5" />
          </div>
          <div className="flex flex-col">
            <span className="text-[15px] font-bold leading-tight tracking-tight text-white">HOSTLIVE</span>
            <span className="font-mono text-[10px] uppercase leading-tight tracking-[0.16em] text-sidebar-foreground/85">
              Studio Ops
            </span>
          </div>
        </div>

        <div className="space-y-5">
          <span className="inline-flex items-center gap-2 rounded-md border border-signal/40 bg-signal/10 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-signal">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-live-pulse rounded-full bg-signal" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-signal" />
            </span>
            On air
          </span>
          <h2 className="text-[28px] font-semibold leading-[1.15] tracking-tight text-white">
            Satu papan untuk
            <br />
            semua studio live.
          </h2>
          <p className="max-w-[260px] text-sm leading-relaxed text-sidebar-foreground">
            Jadwal slot, sesi backup, dan closing harian dalam satu tempat.
          </p>

          <div className="grid grid-cols-8 gap-1 pt-3">
            {SLOT_MOTIF.map((hour, i) => (
              <span
                key={hour}
                className={cn(
                  'flex h-7 items-center justify-center rounded-[3px] border font-mono text-[9px] tabular-nums',
                  i === 9
                    ? 'border-signal/50 bg-signal/15 font-semibold text-signal'
                    : i < 9
                    ? 'border-white/10 bg-white/[0.06] text-sidebar-foreground/70'
                    : 'border-dashed border-white/10 text-sidebar-foreground/35',
                )}
              >
                {String(hour).padStart(2, '0')}
              </span>
            ))}
          </div>
        </div>

        <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-sidebar-foreground/50">
          WIB · UTC+7 · Hostlive
        </div>
      </aside>

      {/* Form */}
      <main className="flex min-h-screen items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-signal text-white">
              <Radio className="h-5 w-5" />
            </div>
            <div className="flex flex-col">
              <span className="text-[15px] font-bold leading-tight tracking-tight text-foreground">HOSTLIVE</span>
              <span className="font-mono text-[10px] uppercase leading-tight tracking-[0.16em] text-muted-foreground">
                Studio Ops
              </span>
            </div>
          </div>

          {challenge ? (
            <div>
              <div className="mb-6 space-y-1.5">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-signal">Langkah 2 dari 2</span>
                <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
                  <ShieldCheck className="h-5 w-5 text-signal" />
                  Verifikasi 2FA
                </h1>
                <p className="text-sm text-muted-foreground">
                  Masukkan 6 digit dari aplikasi authenticator, atau kode pemulihan.
                </p>
              </div>

              {error && (
                <div
                  className="mb-5 flex items-start gap-2.5 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
                  role="alert"
                  aria-live="polite"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleVerify} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[13px] font-medium text-foreground" htmlFor="code">
                    Kode verifikasi
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="123456 / ABCDE-12345"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      className="h-10 pl-9 font-mono tracking-widest"
                      autoFocus
                      required
                    />
                  </div>
                </div>

                <Button type="submit" className="h-10 w-full" disabled={loading || code.trim().length < 6}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Memverifikasi…
                    </>
                  ) : (
                    'Verifikasi'
                  )}
                </Button>

                <button
                  type="button"
                  onClick={backToCredentials}
                  className="w-full text-center text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Kembali ke form login
                </button>
              </form>
            </div>
          ) : (
            <div>
              <div className="mb-6 space-y-1.5">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Masuk</span>
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">Masuk ke akun</h1>
                <p className="text-sm text-muted-foreground">Gunakan kredensial yang diberikan pengelola.</p>
              </div>

              {error && (
                <div
                  className="mb-5 flex items-start gap-2.5 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
                  role="alert"
                  aria-live="polite"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[13px] font-medium text-foreground" htmlFor="username">
                    Username
                  </label>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="username"
                      type="text"
                      placeholder="username"
                      autoComplete="username"
                      autoFocus
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="h-10 pl-9"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[13px] font-medium text-foreground" htmlFor="password">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="password"
                      type="password"
                      placeholder="••••••••"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-10 pl-9"
                      required
                    />
                  </div>
                </div>

                <Button type="submit" className="h-10 w-full" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Memeriksa…
                    </>
                  ) : (
                    'Masuk'
                  )}
                </Button>
              </form>

              <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground/70">
                WIB · UTC+7
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
