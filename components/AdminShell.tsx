'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode, type ComponentType } from 'react';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Radio, Menu, X, Sun, Moon, Clock, ChevronLeft, ChevronRight, LogOut } from 'lucide-react';
import { useMonth } from '@/components/providers/MonthProvider';
import { cn } from '@/lib/utils';
import { activeAdminLink, sectionTabs } from '@/lib/admin-navigation';
import './admin-shell.css';

type Item = { cap: string } | { id: string; href: string; icon: ComponentType<{ className?: string }>; text: string; match: (path: string) => boolean };
type QuickItem = { href: string; icon: ComponentType<{ className?: string }>; label: string; match: (path: string) => boolean };
type Props = { children: ReactNode; menu: Item[]; quick: QuickItem[]; user: { name: string; initials: string; role: string }; logout: () => Promise<void>; clock: string };

export function AdminShell({ children, menu, quick, user, logout, clock }: Props) {
  const pathname = usePathname();
  const { month, setMonth } = useMonth();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const account = useRef<HTMLDetailsElement>(null);
  const current = menu.find((item): item is Exclude<Item, { cap: string }> => !('cap' in item) && item.match(pathname));
  const active = activeAdminLink(pathname);
  const tabs = active ? sectionTabs(active.section) : [];
  const currentTab = tabs.find(tab => tab.links.some(link => link.href === active?.link.href));
  useEffect(() => { setMounted(true); try { setCollapsed(localStorage.getItem('hostlive:admin-sidebar') === 'collapsed'); } catch {} }, []);
  useEffect(() => { setOpen(false); setAccountOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const first = drawer.current?.querySelector<HTMLElement>('button, a');
    first?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
      if (event.key === 'Tab') {
        const items = Array.from(drawer.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled])') ?? []).filter(el => el.getClientRects().length);
        const firstItem = items[0], lastItem = items[items.length - 1];
        if (event.shiftKey && document.activeElement === firstItem) { event.preventDefault(); lastItem?.focus(); }
        else if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); firstItem?.focus(); }
      }
    };
    const media = matchMedia('(min-width: 1024px)');
    const resize = () => { if (media.matches) setOpen(false); };
    media.addEventListener('change', resize);
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey); media.removeEventListener('change', resize); };
  }, [open]);
  useEffect(() => {
    if (!accountOpen) return;
    const close = (event: PointerEvent) => { if (!account.current?.contains(event.target as Node)) setAccountOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setAccountOpen(false); };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', key); };
  }, [accountOpen]);
  function toggleSidebar() {
    setCollapsed(value => { try { localStorage.setItem('hostlive:admin-sidebar', value ? 'expanded' : 'collapsed'); } catch {} return !value; });
  }
  return (
    <div className={cn('admin-shell', collapsed && 'admin-shell--compact', open && 'admin-shell--drawer-open')}>
      <a href="#admin-content" className="admin-skip">Lewati ke konten</a>
      {open && <button type="button" className="admin-backdrop" aria-label="Tutup menu" onClick={() => {setOpen(false); trigger.current?.focus();}} />}
      <aside id="admin-sidebar" ref={drawer} className="admin-sidebar" aria-label="Menu pengelola">
        <div className="admin-brand">
          <Link href="/dashboard" className="admin-brand-link" aria-label="Hostlive Studio Ops">
            <span className="admin-brand-icon"><Radio className="size-5" /></span>
            <span className="admin-sidebar-label"><strong>HOSTLIVE</strong><small>STUDIO OPS</small></span>
          </Link>
          <button type="button" className="admin-drawer-close" aria-label="Tutup menu" onClick={() => {setOpen(false); trigger.current?.focus();}}><X className="size-5" /></button>
        </div>
        <nav className="admin-menu" aria-label="Navigasi admin">
          {menu.map((item, index) => 'cap' in item ? <div className="admin-menu-caption" key={'cap-'+index}><span>{item.cap}</span></div> : (
            <Link key={item.id} href={item.href} title={item.text} aria-label={item.text} aria-current={item.match(pathname) ? 'page' : undefined} className="admin-menu-link">
              <item.icon className="size-[18px] shrink-0" /><span className="admin-sidebar-label">{item.text}</span>
            </Link>
          ))}
        </nav>
        <div className="admin-sidebar-footer"><button type="button" onClick={toggleSidebar} title={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'} aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}>{collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}<span className="admin-sidebar-label">Ciutkan sidebar</span></button></div>
      </aside>
      <div className="admin-workspace" inert={open || undefined}>
        <header className="admin-topbar">
          <div className="admin-topbar-start">
            <button ref={trigger} type="button" className="admin-topbar-button admin-menu-trigger" aria-label="Buka menu" aria-expanded={open} aria-controls="admin-sidebar" onClick={() => setOpen(true)}><Menu className="size-5" /></button>
            <div className="admin-location"><small>Ruang kerja admin</small><strong>{active?.link.label || current?.text || 'Dashboard'}</strong></div>
            <span className="admin-clock"><Clock className="size-3.5 text-signal" />{clock}</span>
          </div>
          <div className="admin-topbar-end">
            {active?.section.id !== 'settings' && !active?.link.localPeriod && <label className="admin-month"><span>Periode</span><input type="month" aria-label="Pilih bulan global" value={month} onChange={e => setMonth(e.target.value)} /></label>}
            <button type="button" className="admin-topbar-button" aria-label="Ganti tema" title="Ganti tema" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>{mounted && resolvedTheme === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}</button>
            <details ref={account} className="admin-account" open={accountOpen} onToggle={e => setAccountOpen(e.currentTarget.open)}>
              <summary aria-label="Menu akun"><span className="admin-avatar">{user.initials || 'HL'}</span><span className="admin-account-name"><strong>{user.name}</strong><small>Administrator</small></span></summary>
              <div className="admin-account-panel"><div><strong>{user.name}</strong><small>Administrator</small></div><Link href="/host" className="admin-account-link"><Radio className="size-4" /> Area Host</Link><button type="button" onClick={logout}><LogOut className="size-4" /> Keluar</button></div>
            </details>
          </div>
        </header>
        <main id="admin-content" className="admin-content" tabIndex={-1}>
          <div className="admin-page">
            {active && tabs.length > 1 && (
              <div className="admin-section-navigation">
                <nav className="admin-section-nav" aria-label={'Menu ' + active.section.label}>
                  {tabs.map(tab => (
                    <Link key={tab.href} href={tab.href} aria-current={currentTab === tab ? 'page' : undefined}>
                      {tab.label}
                    </Link>
                  ))}
                </nav>
                {currentTab && currentTab.links.length > 1 && (
                  <nav className="admin-subsection-nav" aria-label={'Rincian ' + currentTab.label}>
                    {currentTab.links.map(link => (
                      <Link key={link.href} href={link.href} aria-current={active.link.href === link.href ? 'page' : undefined}>{link.label}</Link>
                    ))}
                  </nav>
                )}
              </div>
            )}
            {children}
          </div>
        </main>
        <nav className="admin-bottom-nav" aria-label="Navigasi cepat admin">
          {quick.map(item => <Link key={item.href} href={item.href} aria-current={item.match(pathname) ? 'page' : undefined}><item.icon className="size-5" /><span>{item.label}</span></Link>)}
          <button type="button" onClick={() => setOpen(true)} aria-label="Menu lainnya"><Menu className="size-5" /><span>Lainnya</span></button>
        </nav>
      </div>
    </div>
  );
}
