import { useState, useEffect, useCallback } from 'react';
import { getSessions, getTargets } from '@/lib/api-service';
import type { Session, Target } from '../types';

type Snapshot={key:string;sessions:Session[];target:Target|null};
export function usePerformance(currentMonth:string,userId:string){
 const key=userId+'|'+currentMonth;
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const [failure,setFailure]=useState<{key:string;message:string}|null>(null);
 const [retry,setRetry]=useState(0);
 const refetch=useCallback(()=>setRetry(n=>n+1),[]);
 useEffect(()=>{if(!userId)return;let active=true;setFailure(null);
 (async()=>{try{
 const [s,t]=await Promise.all([getSessions('own',currentMonth),getTargets(currentMonth)]);
 if(!active)return;
 if(!s.ok||!t.ok){setFailure({key,message:!s.ok?s.err:!t.ok?t.err:'Gagal memuat data.'});return;}
 setSnapshot({key,sessions:(s.sessions as Session[]).filter(x=>x.status==='selesai'&&x.date.startsWith(currentMonth+'-')),target:(t.targets as Target[]).find(x=>x.hostId===userId)||null});
 }catch{if(active)setFailure({key,message:'Gagal memuat data performa.'});}})();
 return()=>{active=false};
 },[key,currentMonth,userId,retry]);
 const data=snapshot?.key===key?snapshot:null,error=failure?.key===key?failure.message:null;
 return {sessions:data?.sessions||[],target:data?.target||null,loading:!data&&!error,error,refetch};
}
