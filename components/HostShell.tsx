'use client';

import Link from 'next/link';
import { useEffect,useRef,useState,type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Home,Radio,TrendingUp,UserRound,LogOut,Sun,Moon,ArrowUpRight,Bell } from 'lucide-react';
import { useMonth } from '@/components/providers/MonthProvider';
import { cn } from '@/lib/utils';
import { hostSections, hostSectionPath, hostShowsPeriod } from '@/lib/role-navigation';
import './host-shell.css';
import { HostAvatar } from './HostAvatar';

const icons = { '/host': Home, '/host/live': Radio, '/host/performa': TrendingUp, '/host/profil': UserRound };
const nav = hostSections.map(item => ({ ...item, icon: icons[item.href] }));
export function HostShell({children,user,logout,clock}:{children:ReactNode;user:{name:string;initials:string;role:'host' | 'admin'};logout:()=>Promise<void>;clock:string}){
 const pathname=usePathname(),{month,setMonth}=useMonth(),{resolvedTheme,setTheme}=useTheme();
 const [mounted,setMounted]=useState(false),[accountOpen,setAccountOpen]=useState(false);
 const account=useRef<HTMLDetailsElement>(null);
 const sectionPath = hostSectionPath(pathname);
 const current = nav.find(n => n.href === sectionPath) ?? { label: pathname === '/host/notifikasi' ? 'Notifikasi' : 'Beranda' };
 const showPeriod = hostShowsPeriod(pathname);
 useEffect(()=>setMounted(true),[]);
 useEffect(()=>setAccountOpen(false),[pathname]);
 useEffect(()=>{if(!accountOpen)return;const close=(e:PointerEvent)=>{if(!account.current?.contains(e.target as Node))setAccountOpen(false)};const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setAccountOpen(false)};document.addEventListener('pointerdown',close);document.addEventListener('keydown',key);return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',key)}},[accountOpen]);
 const items=nav.map(n=><Link href={n.href} key={n.href} aria-current={sectionPath===n.href?'page':undefined} className={cn('host-nav-link',n.href==='/host/live'&&'host-nav-live')}><n.icon className="size-5 shrink-0"/><span>{n.label}</span></Link>);
 return <div className="host-shell">
 <a className="host-skip" href="#host-content">Lewati ke konten</a>
 <aside className="host-sidebar"><Link href="/host" className="host-brand"><span className="host-brand-icon"><Radio className="size-5"/></span><span><strong>HOSTLIVE</strong><small>HOST CENTER</small></span></Link><nav aria-label="Menu host">{items}</nav>{(user.role === 'admin')&&<Link className="host-nav-link" href="/dashboard"><ArrowUpRight className="size-5"/> Dashboard admin</Link>}</aside>
 <div className="host-workspace"><header className="host-topbar"><div className="host-title"><span className="host-mobile-logo"><Radio className="size-5"/></span><div><small>HOST CENTER</small><strong>{current.label}</strong></div></div><span className="host-clock">{clock}</span>{showPeriod && <label className="host-period"><span>Periode laporan</span><input type="month" aria-label="Pilih bulan laporan" value={month} onChange={e=>setMonth(e.target.value)}/></label>}<Link href="/host/notifikasi" className="host-icon-button" aria-label="Notifikasi" aria-current={pathname === '/host/notifikasi' ? 'page' : undefined}><Bell className="size-5"/></Link><button type="button" className="host-icon-button" aria-label="Ganti tema" onClick={()=>setTheme(resolvedTheme==='dark'?'light':'dark')}>{mounted&&resolvedTheme==='dark'?<Sun className="size-5"/>:<Moon className="size-5"/>}</button><details ref={account} className="host-account" open={accountOpen} onToggle={e=>setAccountOpen(e.currentTarget.open)}><summary aria-label="Menu akun"><HostAvatar initials={user.initials} className="size-[34px] text-xs"/></summary><div className="host-account-panel"><strong className="break-words">{user.name}</strong><small>{user.role==='admin'?'Administrator / area host':'Host'}</small><Link href="/host/notifikasi"><Bell className="size-4"/> Notifikasi</Link><Link href="/host/profil"><UserRound className="size-4"/> Profil</Link>{(user.role === 'admin')&&<Link href="/dashboard"><ArrowUpRight className="size-4"/> Dashboard admin</Link>}<button type="button" onClick={()=>void logout()}><LogOut className="size-4"/> Keluar</button></div></details></header>
 <main id="host-content" tabIndex={-1} className="host-content"><div className="host-page">
   {sectionPath === '/host/performa' && (
    <nav className="role-section-nav" aria-label="Menu performa">
     <Link href="/host/performa" aria-current={pathname === '/host/performa' ? 'page' : undefined}>Ringkasan & target</Link>
     <Link href="/host/analisis" aria-current={pathname === '/host/analisis' ? 'page' : undefined}>Analisis pesanan</Link>
    </nav>
   )}
   {children}
 </div></main>
 <nav className="host-bottom-nav" aria-label="Navigasi host">{items}</nav></div></div>
}
