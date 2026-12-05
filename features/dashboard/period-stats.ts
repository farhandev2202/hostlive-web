import type { Session, Studio } from './types';

export function buildPeriodStats(sessions:Session[],studios:Studio[],month:string,today:string){
 const [year,m]=month.split('-').map(Number);
 const days=new Date(Date.UTC(year,m,0)).getUTCDate();
 const lastDay=month===today.slice(0,7)?Math.min(days,Number(today.slice(-2))):month>today.slice(0,7)?0:days;
 const daily=Array.from({length:lastDay},(_,i)=>({date:month+'-'+String(i+1).padStart(2,'0'),gmv:0,commission:0,closings:0,sessions:0}));
 const byStudio=new Map(studios.map(s=>[s.id,{id:s.id,name:s.name,active:s.active,gmv:0,commission:0,closings:0,sessions:0,viewers:0}]));
 const byHost=new Map<string,{id:string;name:string;gmv:number;sessions:number}>();
 const hosts=new Set<string>();
 let backups=0,gmv=0,commission=0,closings=0,completed=0,verified=0,viewers=0;
 for(const s of sessions){
  if(!s.date.startsWith(month+'-'))continue;
  hosts.add(s.hostId);
  if(s.status!=='selesai')continue;
  if(s.coverOf){backups++;continue;}
  const v=s.gmv||0,c=s.commission||0,o=s.closings||0,w=s.viewers||0;
  gmv+=v;commission+=c;closings+=o;completed++;viewers+=w;if(s.verified)verified++;
  const st=byStudio.get(s.studioId)||{id:s.studioId,name:s.studioName,active:false,gmv:0,commission:0,closings:0,sessions:0,viewers:0};
  st.gmv+=v;st.commission+=c;st.closings+=o;st.sessions++;st.viewers+=w;byStudio.set(s.studioId,st);
  const h=byHost.get(s.hostId)||{id:s.hostId,name:s.hostName,gmv:0,sessions:0};h.gmv+=v;h.sessions++;byHost.set(s.hostId,h);
  const d=daily[Number(s.date.slice(-2))-1];if(d){d.gmv+=v;d.commission+=c;d.closings+=o;d.sessions++;}
 }
 const studioStats=[...byStudio.values()].filter(s=>s.active||s.sessions>0).sort((a,b)=>b.gmv-a.gmv||a.name.localeCompare(b.name)).map(s=>({...s,share:gmv>0?s.gmv/gmv*100:0,avgGmv:s.sessions?s.gmv/s.sessions:0}));
 return {gmv,commission,closings,completed,verified,viewers,hosts:hosts.size,backups,daily,studioStats,topHosts:[...byHost.values()].sort((a,b)=>b.gmv-a.gmv||a.name.localeCompare(b.name)).slice(0,5)};
}
