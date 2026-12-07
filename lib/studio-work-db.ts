import {query,execute,type RowDataPacket} from './db';
import {parseWorkRules,type WorkRules} from './studio-work-options';
import {isValidDate} from './time';
export const workRulesSchema=`CREATE TABLE IF NOT EXISTS studio_work_rules (
 studio_id VARCHAR(64) NOT NULL, effective_date CHAR(10) NOT NULL, rules_json JSON NOT NULL,
 actor_id VARCHAR(64) NOT NULL, created_at BIGINT NOT NULL,
 PRIMARY KEY(studio_id,effective_date),
 CONSTRAINT fk_work_rules_studio FOREIGN KEY(studio_id) REFERENCES studios(id) ON DELETE CASCADE
 ) ENGINE=InnoDB`;
export async function ensureWorkRules(){await execute(workRulesSchema)}
export type WorkRulesVersion={effectiveDate:string;rules:WorkRules};
export function decodeRules(row:RowDataPacket):WorkRulesVersion{
 const date=String(row.effective_date),rules=parseWorkRules(typeof row.rules_json==='string'?JSON.parse(row.rules_json):row.rules_json);
 if(!rules||!isValidDate(date))throw Error('Aturan jam kerja tersimpan tidak valid.');
 return {effectiveDate:date,rules};
}
export async function workVersions(last:string){
 const rows=await query<RowDataPacket>('SELECT studio_id,effective_date,rules_json FROM studio_work_rules WHERE effective_date<=? ORDER BY studio_id,effective_date',[last]);
 const out=new Map<string,WorkRulesVersion[]>();
 for(const row of rows){const id=String(row.studio_id),list=out.get(id)??[];list.push(decodeRules(row));out.set(id,list)}
 return out;
}
export function versionFor(versions:WorkRulesVersion[]|undefined,date:string){return versions?.filter(v=>v.effectiveDate<=date).at(-1)}
export async function studioVersions(id:string){return (await query<RowDataPacket>('SELECT effective_date,rules_json FROM studio_work_rules WHERE studio_id=? ORDER BY effective_date',[id])).map(decodeRules)}
