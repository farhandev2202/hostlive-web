"use client";

import { ReactNode, useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useRouter, usePathname } from 'next/navigation';
import { Home, Radio, BarChart3, Wallet, Truck, FileSpreadsheet, Settings } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { HostShell } from '@/components/HostShell';
import { adminSections, activeAdminLink } from '@/lib/admin-navigation';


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

  const isAdmin = user.role === 'admin';
  const inHostArea = pathname.startsWith('/host');

  const icons = { dashboard: Home, operations: Radio, sales: BarChart3, finance: Wallet, suppliers: Truck, import: FileSpreadsheet, settings: Settings };
  const adminMenu = adminSections.map(section => ({
    id: section.id,
    href: section.links[0].href,
    icon: icons[section.id as keyof typeof icons],
    text: section.label,
    match: (path: string) => activeAdminLink(path)?.section.id === section.id,
  }));
  const mobileQuickNav = adminMenu.filter(item => ['dashboard', 'operations', 'sales', 'finance'].includes(item.id))
    .map(item => ({ href: item.href, icon: item.icon, label: item.text, match: item.match }));

  if (isAdmin && !inHostArea) {
    return <AdminShell menu={adminMenu} quick={mobileQuickNav} user={user} logout={logout} clock={clock}>{children}</AdminShell>;
  }
  return <HostShell user={user} logout={logout} clock={clock}>{children}</HostShell>;
}
