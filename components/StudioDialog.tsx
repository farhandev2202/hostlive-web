'use client';
import {useEffect,useId,useRef,type ReactNode} from 'react';
import {X} from 'lucide-react';
import {Button} from '@/components/ui/button';
export function StudioDialog({title,description,busy=false,onClose,children,footer,wide=false}:{title:string;description?:string;busy?:boolean;onClose:()=>void;children:ReactNode;footer?:ReactNode;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null),heading=useRef<HTMLHeadingElement>(null),id=useId();
 useEffect(()=>{
  const dialog=ref.current;if(!dialog)return;
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  dialog.showModal();heading.current?.focus();
  return()=>{dialog.close();if(previous?.isConnected)previous.focus()};
 },[]);
 return <dialog ref={ref} aria-labelledby={id} aria-describedby={description?id+'-description':undefined} onCancel={e=>{e.preventDefault();if(!busy)onClose()}} className={'fixed inset-0 m-auto w-[calc(100%-1.5rem)] max-h-[90dvh] overflow-hidden rounded-xl border border-border bg-card p-0 text-card-foreground shadow-xl backdrop:bg-black/55 '+(wide?'max-w-3xl':'max-w-xl')}>
  <div className="flex max-h-[90dvh] min-h-0 flex-col">
   <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-4 sm:px-6"><div className="min-w-0"><h2 ref={heading} id={id} tabIndex={-1} className="text-lg font-semibold tracking-tight">{title}</h2>{description&&<p id={id+'-description'} className="mt-1 text-sm text-muted-foreground">{description}</p>}</div><Button type="button" variant="ghost" size="icon" aria-label="Tutup pengaturan" disabled={busy} onClick={onClose}><X className="size-5"/></Button></header>
   <div className="min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">{children}</div>
   {footer&&<footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-card px-4 py-3 sm:px-6">{footer}</footer>}
  </div>
 </dialog>
}
