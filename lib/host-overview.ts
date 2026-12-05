import type { Session } from './types';

export function hostPeriodStats(sessions:Session[],hostId:string,month:string,today:string){
 const own=sessions.filter(s=>s.hostId===hostId&&s.date.startsWith(month+'-'));
 const main=own.filter(s=>s.status==='selesai'&&!s.coverOf);
 const backups=own.filter(s=>s.status==='selesai'&&s.coverOf);
 const sum=(rows:Session[])=>rows.reduce((a,s)=>({gmv:a.gmv+(s.gmv||0),closings:a.closings+(s.closings||0),viewers:a.viewers+(s.viewers||0),ms:a.ms+Math.max(0,(s.endedAt??s.startedAt)-s.startedAt)}),{gmv:0,closings:0,viewers:0,ms:0});
 const totals=sum(main),backupTotals=sum(backups);
 const [year,m]=month.split('-').map(Number);
 const last=month===today.slice(0,7)?Number(today.slice(-2)):month>today.slice(0,7)?0:new Date(Date.UTC(year,m,0)).getUTCDate();
 const daily=Array.from({length:last},(_,i)=>({date:month+'-'+String(i+1).padStart(2,'0'),gmv:0,closings:0}));
 for(const s of main){const d=daily[Number(s.date.slice(-2))-1];if(d){d.gmv+=s.gmv||0;d.closings+=s.closings||0;}}
 return {...totals,sessions:main.length,backupSessions:backups.length,backupMs:backupTotals.ms,verified:main.filter(s=>s.verified).length,unverified:main.filter(s=>!s.verified).length,avg:main.length?totals.gmv/main.length:0,daily,recent:[...own].filter(s=>s.status==='selesai').sort((a,b)=>b.startedAt-a.startedAt).slice(0,5)};
}
