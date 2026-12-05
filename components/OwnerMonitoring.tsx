'use client';
import {useState,useEffect,useRef} from 'react';
import {useTheme} from 'next-themes';
import {Home,ChartNoAxesCombined,Wallet,FileText,Moon,Sun,Radio,LogOut,Menu,X,ChevronLeft,ChevronRight,BarChart3} from 'lucide-react';
import {BusinessPeriods,type BusinessView} from './BusinessPeriods';
import {AnalysisData} from './AnalysisData';
import {usePathname,useRouter} from 'next/navigation';
type OwnerView=BusinessView|'analysis';
import {useAuth} from '@/components/providers/AuthProvider';
import './admin-shell.css';
import './owner-shell.css';

const menu=[
 {id:'summary',label:'Beranda',icon:Home},
 {id:'performance',label:'Performa',icon:ChartNoAxesCombined},
 {id:'finance',label:'Keuangan',icon:Wallet},
 {id:'report',label:'Laporan',icon:FileText},
 {id:'analysis',label:'Analisis Data',icon:BarChart3}
] as const;
export function OwnerMonitoring({preview=false}:{preview?:boolean}){
 const [localView,setView]=useState<OwnerView>('summary');
 const pathname=usePathname(),router=useRouter();
 const view:OwnerView=!preview&&pathname==='/dashboard/analytics-data'?'analysis':localView;
 const [open,setOpen]=useState(false),[collapsed,setCollapsed]=useState(false),[mounted,setMounted]=useState(false);
 const {user,logout}=useAuth();
 const {resolvedTheme,setTheme}=useTheme();
 const drawer=useRef<HTMLElement>(null),trigger=useRef<HTMLButtonElement>(null),main=useRef<HTMLElement>(null);
 const current=menu.find(x=>x.id===view)!;
 useEffect(()=>{setMounted(true);try{setCollapsed(localStorage.getItem('hostlive:owner-sidebar')==='collapsed')}catch{}},[]);
 useEffect(()=>{
  if(!open||preview)return;
  const prev=document.body.style.overflow;
  document.body.style.overflow='hidden';
  drawer.current?.querySelector<HTMLButtonElement>('button')?.focus();
  const close=()=>{setOpen(false);trigger.current?.focus()};
  const key=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();close()}
   if(e.key==='Tab'){
    const items=Array.from(drawer.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])')??[]).filter(x=>x.getClientRects().length);
    if(!items.length)return;
    const first=items[0],last=items[items.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
   }
  };
  const mq=matchMedia('(min-width:1024px)'),resize=()=>{if(mq.matches)setOpen(false)};
  mq.addEventListener('change',resize);window.addEventListener('keydown',key);
  return()=>{document.body.style.overflow=prev;mq.removeEventListener('change',resize);window.removeEventListener('keydown',key)};
 },[open,preview]);
 function select(next:OwnerView){if(preview)setView(next);else if(next==='analysis')router.push('/dashboard/analytics-data');else{setView(next);if(pathname!=='/dashboard/owner')router.push('/dashboard/owner')}setOpen(false);if(open)trigger.current?.focus()}
 function collapse(){setCollapsed(v=>{try{localStorage.setItem('hostlive:owner-sidebar',v?'expanded':'collapsed')}catch{}return !v})}
 const themeButton=<button type="button" className="admin-topbar-button" aria-label="Ganti tema" title="Ganti tema" onClick={()=>setTheme(resolvedTheme==='dark'?'light':'dark')}>{mounted&&resolvedTheme==='dark'?<Sun className="size-[18px]"/>:<Moon className="size-[18px]"/>}</button>;
 if(preview)return <div className="mx-auto min-w-0 max-w-5xl space-y-4"><p role="status" className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">Pratinjau konten Owner untuk Admin. Hak akses akun tidak berubah.</p><nav aria-label="Pratinjau menu Owner" className="grid grid-cols-2 gap-2 sm:grid-cols-5">{menu.map(x=><button type="button" key={x.id} aria-pressed={view===x.id} onClick={()=>select(x.id)} className={'flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border px-2 py-2 text-sm '+(view===x.id?'bg-primary text-primary-foreground':'bg-card')}><x.icon className="size-4"/>{x.label}</button>)}</nav>{view==='analysis'?<AnalysisData embedded/>:<BusinessPeriods selectedView={view} compact/>}</div>;
 return <div className={'admin-shell owner-shell'+(open?' admin-shell--drawer-open':'')+(collapsed?' admin-shell--compact':'')}>
  <a href="#owner-content" className="admin-skip">Lewati ke konten</a>
  {open&&<button type="button" className="admin-backdrop" aria-label="Tutup menu" onClick={()=>{setOpen(false);trigger.current?.focus()}}/>}
  <aside id="owner-sidebar" ref={drawer} className="admin-sidebar" aria-label="Sidebar Owner">
   <div className="admin-brand"><button className="admin-brand-link" type="button" onClick={()=>select('summary')} aria-label="Hostlive Beranda"><span className="admin-brand-icon"><Radio className="size-5"/></span><span className="admin-sidebar-label text-left"><strong>HOSTLIVE</strong><small>OWNER CENTER</small></span></button><button type="button" className="admin-drawer-close" aria-label="Tutup menu" onClick={()=>{setOpen(false);trigger.current?.focus()}}><X className="size-5"/></button></div>
   <nav className="admin-menu" aria-label="Menu Owner"><div className="admin-menu-caption"><span>Monitoring bisnis</span></div>{menu.map(x=><button type="button" key={x.id} title={x.label} aria-label={x.label} aria-current={view===x.id?'page':undefined} className="admin-menu-link owner-menu-link" onClick={()=>select(x.id)}><x.icon className="size-[18px] shrink-0"/><span className="admin-sidebar-label">{x.label}</span></button>)}</nav>
   <div className="admin-sidebar-footer"><button type="button" onClick={collapse} title={collapsed?'Perluas sidebar':'Ciutkan sidebar'} aria-label={collapsed?'Perluas sidebar':'Ciutkan sidebar'}>{collapsed?<ChevronRight className="size-4"/>:<ChevronLeft className="size-4"/>}<span className="admin-sidebar-label">Ciutkan sidebar</span></button></div>
  </aside>
  <div className="admin-workspace" inert={open||undefined}>
   <header className="admin-topbar owner-topbar">
    <div className="admin-topbar-start"><button ref={trigger} type="button" className="admin-topbar-button admin-menu-trigger" aria-label="Buka menu" aria-expanded={open} aria-controls="owner-sidebar" onClick={()=>setOpen(true)}><Menu className="size-5"/></button><div className="admin-location"><small>RUANG KERJA OWNER</small><strong>{current.label}</strong></div></div>
    <div className="admin-topbar-end">{themeButton}<details className="admin-account"><summary aria-label="Menu akun"><span className="admin-avatar">{user?.initials||'HL'}</span><span className="admin-account-name"><strong>{user?.name||'Owner'}</strong><small>Owner</small></span></summary><div className="admin-account-panel"><div><strong className="break-words">{user?.name||'Owner'}</strong><small>Owner</small></div><button type="button" onClick={()=>void logout()}><LogOut className="size-4"/> Keluar</button></div></details></div>
   </header>
   <main id="owner-content" ref={main} className="admin-content" tabIndex={-1}><div className="admin-page owner-page space-y-4"><div><h1 className="font-semibold tracking-tight">{current.label==='Beranda'?'Ringkasan bisnis':current.label}</h1><p className="mt-1 text-sm text-muted-foreground">{view==='summary'?'Penjualan dan pendapatan dalam satu ringkasan.':view==='performance'?'Bandingkan performa studio dan host.':view==='finance'?'Pantau komisi, pencairan dan saldo.':view==='analysis'?'Analisis tren GMV, komisi dan TMS.':'Lihat dan unduh laporan bisnis.'}</p></div>{view==='analysis'?<AnalysisData embedded/>:<BusinessPeriods selectedView={view} compact/>}</div></main>
   <nav className="admin-bottom-nav owner-bottom-nav" aria-label="Navigasi cepat Owner">{menu.map(x=><button key={x.id} type="button" aria-current={view===x.id?'page':undefined} onClick={()=>select(x.id)}><x.icon className="size-5"/><span>{x.id==='analysis'?'Analisis':x.label}</span></button>)}</nav>
  </div>
 </div>
}
