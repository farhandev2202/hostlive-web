import {campaignSlots} from './campaign';
import {describeWorkRevision,workSelectionKey} from './studio-work-options';
import {buildStudioPlan,defaultStudioConfig,type StudioRules} from './studio-config';
import {occupiedSlotEnd,type OccupiedSession,type DailyOperation} from './studio-adaptive';
import {campaignDay,type WorkOption,type WorkRules} from './studio-work-options';

export type SessionWorkChoice={key:string;name:string;open:number;close:number;duration:number|null};
export type BoardStudio=StudioRules&{active?:boolean;dailyOperations?:DailyOperation[];workChoicesByDate?:Record<string,SessionWorkChoice[]>};
export function studioOnDate(studio:BoardStudio,date:string):StudioRules{
 return {...studio,dailyOperation:studio.dailyOperations?.find(o=>o.date===date)??(studio.dailyOperation?.date===date?studio.dailyOperation:undefined)};
}
export function studioScheduleName(studio:BoardStudio,date:string,minute:number){
 const s=studioOnDate(studio,date);
 const campaign=s.campaigns?.find(c=>campaignSlots([c],date).includes(Math.floor(minute/60)*60));
 if(campaign)return campaign.name;
 if(s.dates24h.includes(date))return '24 jam';
 const revision=s.dailyOperation?.revisions.findLast(r=>r.effective<=minute);
 return revision?describeWorkRevision(revision):'Reguler';
}

export function studioScheduleKey(studio:StudioRules,date:string){
 if(studio.dailyOperation?.enabled&&studio.workRules)return workSelectionKey(studio.dailyOperation);
 return JSON.stringify([date,buildStudioPlan(studio,date),studio.campaigns??[],studio.dates24h.includes(date)]);
}

export function sessionWorkChoices(studio:BoardStudio,date:string):SessionWorkChoice[]{
 const s=studioOnDate(studio,date);
 const plan=buildStudioPlan(s,date),config=s.config??defaultStudioConfig();
 const choices:SessionWorkChoice[]=[];
 function add(name:string,open:number,close:number,duration:number|null,id:string){
  if(open>=close)return;
  const key=JSON.stringify([id,name,open,close,duration]);
  if(!choices.some(o=>o.key===key))choices.push({key,name,open,close,duration});
 }
 if(campaignDay(s,date)){
  if(plan.length)add(studioScheduleName(s,date,campaignSlots(s.campaigns??[],date)[0]??0),plan[0].start,Math.max(...plan.map(p=>p.end)),config.duration,'campaign');
  return choices;
 }
 const addOption=(o:WorkOption)=>add(o.name,o.open,o.close,o.duration,o.id);
 const revisions=s.dailyOperation?.revisions??[];
 for(const rev of [...revisions].reverse()){
  if(rev.option)addOption(rev.option);
  else add(rev.duration===null?'Sendiri':'Rotasi',rev.open,rev.close,rev.duration,'historical');
 }
 const rules:WorkRules|undefined=s.workRules;
 if(rules){
  const def=rules.options.find(o=>o.id===rules.defaultId);
  if(def)addOption(def);
  rules.options.forEach(addOption);
 }
 if(!choices.length)add(config.duration===null?'Fleksibel':'Normal',s.openHour*60,s.closeHour*60,config.duration,'base');
 return choices;
}
export function validChoiceSlot(choice:SessionWorkChoice,start:number,end:number){
 return Number.isInteger(start)&&Number.isInteger(end)&&start>=choice.open&&end<=choice.close&&end>start&&(choice.duration===null||end-start<=choice.duration);
}
export function choiceForRange(choices:SessionWorkChoice[],start:number|null,end:number|null,flexible?:boolean){
 if(start===null||end===null)return choices[0];
 return choices.find(c=>(flexible===undefined||flexible===(c.duration===null))&&validChoiceSlot(c,start,end));
}
export function suggestedChoiceRange(c:SessionWorkChoice,start:number|null,end:number|null){
 if(start!==null&&end!==null&&validChoiceSlot(c,start,end))return {start,end};
 const a=start!==null&&start>=c.open&&start<c.close?start:c.open;
 return {start:a,end:c.duration===null?c.close:Math.min(c.close,c.open+(Math.floor((a-c.open)/c.duration)+1)*c.duration)};
}
type BoardRow=OccupiedSession&{id:string};
export type BoardSlot<T extends BoardRow>={start:number;end:number;flexible:boolean;session?:T};
/** Occupied sessions appear exactly once. Only unused planned slots are added.
 * Flexible windows may contain several actual sessions and free subranges. */
export function sessionBoardSlots<T extends BoardRow>(studio:BoardStudio,date:string,sessions:T[]):BoardSlot<T>[]{
 const s=studioOnDate(studio,date);
 const actual=sessions.filter(x=>x.date===date).map(session=>({start:session.slotStart,end:occupiedSlotEnd(session),flexible:!!session.flexible,session}));
 const out:BoardSlot<T>[]=[...actual];
 const isFlexibleBase=!s.dailyOperation&&(s.config??defaultStudioConfig()).duration===null;
 for(const p of studio.active===false?[]:buildStudioPlan(s,date)){
  const hits=actual.filter(x=>x.start<p.end&&x.end>p.start).sort((a,b)=>a.start-b.start);
  const flexible=!!p.flexible||isFlexibleBase;
  if(!hits.length){out.push({start:p.start,end:p.end,flexible});continue}
  if(!flexible)continue;
  let cursor=p.start;
  for(const hit of hits){if(hit.start>cursor)out.push({start:cursor,end:Math.min(hit.start,p.end),flexible:true});cursor=Math.max(cursor,hit.end)}
  if(cursor<p.end)out.push({start:cursor,end:p.end,flexible:true});
 }
 return out.sort((a,b)=>a.start-b.start||Number(!!b.session)-Number(!!a.session)||a.end-b.end);
}
