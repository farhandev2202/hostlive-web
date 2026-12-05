"use client";

import { ReactNode, useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useRouter, usePathname } from 'next/navigation';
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
  AlertTriangle,
  History,
  Scale,
  Wallet,
  Database,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { HostShell } from '@/components/HostShell';
import { OwnerMonitoring } from '@/components/OwnerMonitoring';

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
  const router = useRouter();
  const pathname = usePathname();
  const [clock, setClock] = useState('--:-- WIB');

  useEffect(() => {
    if (!loading && !user) {
      router.push('/login');
    }
  }, [user, loading, router]);

  useEffect(() => {
    const tick = () => {
      const jakarta = new Date(Date.now() + 7 * 3600000);
      const h = String(jakarta.getUTCHours()).padStart(2, '0');
      const m = String(jakarta.getUTCMinutes()).padStart(2, '0');
      const d = String(jakarta.getUTCDate()).padStart(2, '0');
      const mo = String(jakarta.getUTCMonth() + 1).padStart(2, '0');
      const y = jakarta.getUTCFullYear();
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

  // Owner has its own presentation shell, not the operational admin sidebar.
  if (user.role === 'owner') {
    return <OwnerMonitoring />;
  }
  const isAdmin = user.role === 'admin';
  const inHostArea = pathname.startsWith('/host');

  const mobileQuickNav = [
          { href: '/dashboard', icon: Home, label: 'Dashboard', match: (p: string) => p === '/dashboard' },
          { href: '/dashboard/sessions', icon: Video, label: 'Sesi', match: (p: string) => p.startsWith('/dashboard/sessions') },
          { href: '/dashboard/import', icon: FileSpreadsheet, label: 'Import', match: (p: string) => p === '/dashboard/import' },
          { href: '/dashboard/reports', icon: PieChart, label: 'Rekap', match: (p: string) => p.startsWith('/dashboard/reports') },
        ];

  const adminMenu: MenuItem[] = [
    { cap: 'Pantau' },

    { id: 'dashboard', href: '/dashboard', icon: Home, text: 'Dashboard', match: (p) => p === '/dashboard' },
    { id: 'sessions', href: '/dashboard/sessions', icon: Video, text: 'Sesi Live', match: (p) => p.startsWith('/dashboard/sessions') },
    { cap: 'Kelola' },
    { id: 'hosts', href: '/dashboard/hosts', icon: Users, text: 'Host Live', match: (p) => p.startsWith('/dashboard/hosts') },
    { id: 'studios', href: '/dashboard/studios', icon: Box, text: 'Studio', match: (p) => p.startsWith('/dashboard/studios') },
    { cap: 'Laporan' },
    { id: 'reports', href: '/dashboard/reports', icon: PieChart, text: 'Rekap Bulanan', match: (p) => p.startsWith('/dashboard/reports') },
    { id: 'analytics', href: '/dashboard/analytics', icon: BarChart3, text: 'Analitik Penjualan', match: (p) => (p === '/dashboard/analytics' || p.startsWith('/dashboard/analytics/')) || p === '/dashboard/tms-analytics' },
    { id: 'analytics-data', href: '/dashboard/analytics-data', icon: TrendingUp, text: 'Analisis Data', match: (p) => p === '/dashboard/analytics-data' },
    { id: 'periods', href: '/dashboard/periods', icon: TrendingUp, text: 'Perbandingan Periode', match: (p) => p.startsWith('/dashboard/periods') },
    { id: 'finance', href: '/dashboard/finance', icon: Wallet, text: 'Keuangan', match: (p) => p.startsWith('/dashboard/finance') },
    { cap: 'Data' },
    { id: 'import', href: '/dashboard/import', icon: FileSpreadsheet, text: 'Import Excel', match: (p) => p === '/dashboard/import' },
    { id: 'orders', href: '/dashboard/orders', icon: FileText, text: 'Transaksi TikTok', match: (p) => p.startsWith('/dashboard/orders') },
    { id: 'tms', href: '/dashboard/tms', icon: AlertTriangle, text: 'Data TMS', match: (p) => p === '/dashboard/tms' },
    { id: 'import-history', href: '/dashboard/import-history', icon: History, text: 'Riwayat Import', match: (p) => p.startsWith('/dashboard/import-history') },
    { id: 'reconciliation', href: '/dashboard/reconciliation', icon: Scale, text: 'Rekonsiliasi GMV', match: (p) => p.startsWith('/dashboard/reconciliation') },
    { id: 'unmatched', href: '/dashboard/unmatched', icon: Clock4, text: 'Order Luar Jam', match: (p) => p.startsWith('/dashboard/unmatched') },
    { cap: 'Sistem' },
    { id: 'accounts', href: '/dashboard/accounts', icon: UserIcon, text: 'Manajemen Akun', match: (p) => p.startsWith('/dashboard/accounts') },
    { id: 'backup', href: '/dashboard/backup', icon: Database, text: 'Backup & Restore', match: (p) => p.startsWith('/dashboard/backup') },
    { id: 'audit', href: '/dashboard/audit', icon: FileText, text: 'Audit Log', match: (p) => p.startsWith('/dashboard/audit') },
    { id: 'security', href: '/dashboard/security', icon: ShieldCheck, text: 'Keamanan', match: (p) => p.startsWith('/dashboard/security') },
    { cap: 'Akun' },
    { id: 'host', href: '/host', icon: Radio, text: 'Area Host', match: (p) => p.startsWith('/host') },
  ];

  if (isAdmin && !inHostArea) {
    return <AdminShell menu={adminMenu} quick={mobileQuickNav} user={user} logout={logout} clock={clock}>{children}</AdminShell>;
  }
  return <HostShell user={user} logout={logout} clock={clock}>{children}</HostShell>;
}
