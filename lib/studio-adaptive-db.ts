import {query,execute,type RowDataPacket} from './db';
import {parseDailyRevision,type DailyOperation,type DailyRevision} from './studio-adaptive';
import {campaignDay,defaultWorkOperation,type WorkRules} from './studio-work-options';
import {workVersions,versionFor} from './studio-work-db';
import type {StudioRules} from './studio-config';
import {sessionWorkChoices,type SessionWorkChoice} from './session-work-plan';

export const adaptiveSchema=[
 `CREATE TABLE IF NOT EXISTS studio_daily_modes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, studio_id VARCHAR(64) NOT NULL, date CHAR(10) NOT NULL,
 effective_min SMALLINT UNSIGNED NOT NULL, revision_json JSON NOT NULL, actor_id VARCHAR(64) NOT NULL, created_at BIGINT NOT NULL,
 KEY idx_daily_mode_date(date,studio_id,effective_min,id),
 CONSTRAINT fk_daily_mode_studio FOREIGN KEY(studio_id) REFERENCES studios(id) ON DELETE CASCADE
 ) ENGINE=InnoDB`
];
// Keep historical daily snapshots and the old template table (if present), but never read the obsolete template.
export async function ensureAdaptiveTables(){
 for(const ddl of adaptiveSchema)await execute(ddl);
 const rows=await query<RowDataPacket>("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='sessions' AND COLUMN_NAME='flexible_session'");
 if(!rows.length)try{await execute('ALTER TABLE sessions ADD COLUMN flexible_session TINYINT(1) NOT NULL DEFAULT 0')}catch(e){if((e as {code?:string}).code!=='ER_DUP_FIELDNAME')throw e}
}
export function decodeRevision(row:RowDataPacket):DailyRevision{
 const rev=parseDailyRevision(typeof row.revision_json==='string'?JSON.parse(row.revision_json):row.revision_json);
 if(!rev||rev.effective!==Number(row.effective_min))throw Error('Riwayat jam kerja tidak valid.');
 return rev;
}
export function operationFor(studio:StudioRules,date:string,rules:WorkRules|undefined,history:DailyRevision[]):DailyOperation|undefined{
 if(campaignDay(studio,date))return undefined;
 if(history.length)return {date,enabled:true,revisions:history};
 return rules?defaultWorkOperation(rules,date):undefined;
}
async function historyBetween(first:string,last:string){
 const rows=await query<RowDataPacket>('SELECT studio_id,date,effective_min,revision_json FROM studio_daily_modes WHERE date>=? AND date<=? ORDER BY date,effective_min,id',[first,last]);
 const revisions=new Map<string,DailyRevision[]>();
 for(const row of rows){const key=String(row.studio_id)+'|'+String(row.date),list=revisions.get(key)??[];list.push(decodeRevision(row));revisions.set(key,list)}
 return revisions;
}
export async function attachDailyOperations<T extends StudioRules>(studios:T[],date:string):Promise<T[]>{
 if(!studios.length)return studios;
 const [versions,history]=await Promise.all([workVersions(date),historyBetween(date,date)]);
 return studios.map(studio=>{
  const rules=versionFor(versions.get(studio.id),date)?.rules;
  const dailyOperation=operationFor(studio,date,rules,history.get(studio.id+'|'+date)??[]);
  return {...studio,...(rules?{workRules:rules}:{}),...(dailyOperation?{dailyOperation}:{})};
 });
}
export async function attachDailyCalendar<T extends StudioRules>(studios:T[],month:string):Promise<(T&{dailyOperations:DailyOperation[];workChoicesByDate:Record<string,SessionWorkChoice[]>})[]>{
 const first=month+'-01',count=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate(),last=month+'-'+String(count).padStart(2,'0');
 const [versions,history]=await Promise.all([workVersions(last),historyBetween(first,last)]);
 return studios.map(s=>{const dailyOperations:DailyOperation[]=[],workChoicesByDate:Record<string,SessionWorkChoice[]>={};for(let i=1;i<=count;i++){const date=month+'-'+String(i).padStart(2,'0'),rules=versionFor(versions.get(s.id),date)?.rules,operation=operationFor(s,date,rules,history.get(s.id+'|'+date)??[]);if(operation)dailyOperations.push(operation);workChoicesByDate[date]=sessionWorkChoices({...s,workRules:rules,dailyOperation:operation},date)}return {...s,dailyOperations,workChoicesByDate}});
}
