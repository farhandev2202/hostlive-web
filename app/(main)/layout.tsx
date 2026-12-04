"use client";

import Link from 'next/link';
import { ReactNode, useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useMonth } from '@/components/providers/MonthProvider';
import { useRouter, usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  Home,
  Video,
  Users,
  Box,
  PieChart,
  FileText,
  Radio,
  TrendingUp,
  User as UserIcon,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  Clock,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Clock4,
  BarChart3,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type MenuCap = { cap: string };
type MenuLink = {
  id: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  text: string;
  match: (p: string) => boolean;
};
type MenuItem = MenuCap | MenuLink;

export default function MainLayout({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { month, setMonth } = useMonth();
  const router = useRouter();
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [clock, setClock] = useState('--:-- WIB');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      router.push('/login');
    }
  }, [user, loading, router]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const utc = now.getTime() + now.getTimezoneOffset() * 60000;
      const jakarta = new Date(utc + 7 * 3600000);
      const h = String(jakarta.getHours()).padStart(2, '0');
      const m = String(jakarta.getMinutes()).padStart(2, '0');
      const d = String(jakarta.getDate()).padStart(2, '0');
      const mo = String(jakarta.getMonth() + 1).padStart(2, '0');
      const y = jakarta.getFullYear();
      setClock(`${d}/${mo}/${y} ${h}:${m} WIB`);
    };
    tick();
    const interval = setInterval(tick, 30000);
    return () => clearInterval(interval);
  }, []);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-signal text-white">
            <Radio className="h-5 w-5" />
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            Memuat Hostlive…
          </span>
        </div>
      </div>
    );
  }

  const isAdmin = user.role === 'admin';
  const inHostArea = pathname.startsWith('/host');

  const mobileQuickNav =
    isAdmin && !inHostArea
      ? [
          { href: '/dashboard', icon: Home, label: 'Dashboard', match: (p: string) => p === '/dashboard' },
          { href: '/dashboard/sessions', icon: Video, label: 'Sesi', match: (p: string) => p.startsWith('/dashboard/sessions') },
          { href: '/dashboard/import', icon: FileSpreadsheet, label: 'Import', match: (p: string) => p.startsWith('/dashboard/import') },
          { href: '/dashboard/reports', icon: PieChart, label: 'Rekap', match: (p: string) => p.startsWith('/dashboard/reports') },
        ]
      : [
          { href: '/host', icon: Radio, label: 'Live', match: (p: string) => p === '/host' },
          { href: '/host/performa', icon: TrendingUp, label: 'Performa', match: (p: string) => p.startsWith('/host/performa') },
          { href: '/host/analisis', icon: BarChart3, label: 'Analisis', match: (p: string) => p.startsWith('/host/analisis') },
          { href: '/host/profil', icon: UserIcon, label: 'Profil', match: (p: string) => p.startsWith('/host/profil') },
        ];

  const adminMenu: MenuItem[] = [
    { cap: 'Pantau' },
    { id: 'dashboard', href: '/dashboard', icon: Home, text: 'Dashboard', match: (p) => p === '/dashboard' },
    { id: 'sessions', href: '/dashboard/sessions', icon: Video, text: 'Sesi Live', match: (p) => p.startsWith('/dashboard/sessions') },
    { cap: 'Kelola' },
    { id: 'hosts', href: '/dashboard/hosts', icon: Users, text: 'Host', match: (p) => p.startsWith('/dashboard/hosts') },
    { id: 'studios', href: '/dashboard/studios', icon: Box, text: 'Studio', match: (p) => p.startsWith('/dashboard/studios') },
    { cap: 'Laporan' },
    { id: 'reports', href: '/dashboard/reports', icon: PieChart, text: 'Rekap Bulanan', match: (p) => p.startsWith('/dashboard/reports') },
    { id: 'analytics', href: '/dashboard/analytics', icon: BarChart3, text: 'Analitik', match: (p) => p.startsWith('/dashboard/analytics') },
    { cap: 'Data' },
    { id: 'import', href: '/dashboard/import', icon: FileSpreadsheet, text: 'Import Excel', match: (p) => p.startsWith('/dashboard/import') },
    { id: 'unmatched', href: '/dashboard/unmatched', icon: Clock4, text: 'Order Luar Jam', match: (p) => p.startsWith('/dashboard/unmatched') },
    { cap: 'Sistem' },
    { id: 'audit', href: '/dashboard/audit', icon: FileText, text: 'Audit Log', match: (p) => p.startsWith('/dashboard/audit') },
    { id: 'security', href: '/dashboard/security', icon: ShieldCheck, text: 'Keamanan', match: (p) => p.startsWith('/dashboard/security') },
    { cap: 'Akun' },
    { id: 'host', href: '/host', icon: Radio, text: 'Area Host', match: (p) => p.startsWith('/host') },
  ];

  const hostMenu: MenuItem[] = [
    { cap: 'Live' },
    { id: 'host', href: '/host', icon: Radio, text: 'Sesi Live', match: (p) => p === '/host' },
    { id: 'performa', href: '/host/performa', icon: TrendingUp, text: 'Performa', match: (p) => p.startsWith('/host/performa') },
    { id: 'analisis', href: '/host/analisis', icon: BarChart3, text: 'Analisis Order', match: (p) => p.startsWith('/host/analisis') },
    { cap: 'Akun' },
    { id: 'profil', href: '/host/profil', icon: UserIcon, text: 'Profil', match: (p) => p.startsWith('/host/profil') },
  ];

  const displayMenu: MenuItem[] =
    isAdmin && inHostArea
      ? [
          ...hostMenu,
          { cap: 'Pengelola' },
          { id: 'back-admin', href: '/dashboard', icon: Home, text: 'Kembali ke Dashboard', match: () => false },
        ]
      : isAdmin
      ? adminMenu
      : hostMenu;

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-all duration-300 md:sticky md:top-0 md:h-screen md:translate-x-0',
          collapsed ? 'md:w-18' : 'md:w-64',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Brand */}
        <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-4">
          <Link href={isAdmin ? '/dashboard' : '/host'} aria-label={collapsed ? 'Hostlive Studio Ops' : undefined} className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-signal text-white">
              <Radio className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="flex flex-col">
                <span className="text-[15px] font-bold leading-tight tracking-tight text-white">HOSTLIVE</span>
                <span className="font-mono text-[10px] uppercase leading-tight tracking-[0.16em] text-sidebar-foreground/85">
                  Studio Ops
                </span>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-sidebar-accent md:hidden"
            aria-label="Tutup menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {displayMenu.map((item, idx) => {
            if ('cap' in item) {
              if (collapsed) return <div key={`cap-${idx}`} className="my-2 border-t border-sidebar-border" />;
              return (
                <div
                  key={`cap-${idx}`}
                  className="px-3 pt-4 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-sidebar-foreground/80 first:pt-0"
                >
                  {item.cap}
                </div>
              );
            }
            const Icon = item.icon;
            const active = item.match(pathname);
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-label={collapsed ? item.text : undefined}
                title={collapsed ? item.text : undefined}
                className={cn(
                  'group relative flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-sidebar-accent text-white'
                    : 'text-sidebar-foreground hover:bg-sidebar-accent/70 hover:text-white',
                  collapsed && 'justify-center px-2'
                )}
              >
                {active && (
                  <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-signal" aria-hidden="true" />
                )}
                <Icon className={cn('h-4.5 w-4.5 shrink-0', active ? 'text-signal' : 'text-sidebar-foreground/70 group-hover:text-white')} />
                {!collapsed && <span className="truncate">{item.text}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer: Collapse toggle (desktop) */}
        <div className="hidden border-t border-sidebar-border p-3 md:flex md:justify-end">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-white"
            title={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <><ChevronLeft className="h-4 w-4" /><span>Ciutkan</span></>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-card/80 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground md:hidden"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-[11px] font-medium text-muted-foreground lg:flex">
              <Clock className="h-3.5 w-3.5 text-signal" />
              <span className="font-mono tabular-nums tracking-tight">{clock}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1">
              <span className="hidden text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:inline">
                Bulan
              </span>
              <input
                id="global-month"
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="h-7 rounded border-0 bg-transparent px-1 text-sm text-foreground focus:outline-none focus:ring-0"
                aria-label="Pilih bulan global"
              />
            </div>
            {mounted && (
              <button
                type="button"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                aria-label="Ganti tema"
                title={theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            )}

            <div className="flex items-center gap-2.5 rounded-md border border-border bg-card px-2 py-1.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/10 font-mono text-[11px] font-bold text-primary">
                {user.initials || 'HL'}
              </div>
              <div className="hidden flex-col text-left lg:flex">
                <span className="text-xs font-semibold leading-tight text-foreground">{user.name}</span>
                <span className="font-mono text-[10px] uppercase leading-tight tracking-[0.12em] text-muted-foreground">{user.role}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={logout}
              className="flex h-10 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
              title="Keluar"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-3.5 pb-24 sm:p-6 sm:pb-24 md:pb-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>

        {/* Mobile Bottom Navigation (< lg) */}
        <nav
          aria-label="Navigasi cepat mobile"
          className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-border bg-card/95 px-2 backdrop-blur-md md:hidden"
        >
          {mobileQuickNav.map((nav) => {
            const Icon = nav.icon;
            const active = nav.match(pathname);
            return (
              <Link
                key={nav.href}
                href={nav.href}
                className={cn(
                  'flex min-w-14 flex-col items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                  active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className={cn('h-5 w-5', active && 'text-primary')} />
                <span>{nav.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
