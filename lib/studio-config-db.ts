import { query,execute,type RowDataPacket } from './db';
import { buildStudioPlan,type StudioRules,type StudioConfig } from './studio-config';
let ready:Promise<void>|undefined;
export function ensureStudioConfig(){if(!ready)ready=(async()=>{const rows=await query<RowDataPacket>("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='studios' AND COLUMN_NAME IN ('config_json','archived','campaigns_json')");for(const [name,ddl] of [['config_json','ALTER TABLE studios ADD COLUMN config_json JSON NULL'],['archived','ALTER TABLE studios ADD COLUMN archived TINYINT(1) NOT NULL DEFAULT 0'],['campaigns_json','ALTER TABLE studios ADD COLUMN campaigns_json JSON NULL']])if(!rows.some(r=>r.COLUMN_NAME===name))try{await execute(ddl)}catch(e){if((e as {code?:string}).code!=='ER_DUP_FIELDNAME')throw e}})().catch(e=>{ready=undefined;throw e});return ready}
export async function validateAssignedHosts(c:StudioConfig){
 const ids=[...new Set([...c.assignments.map(a=>a.hostId),...c.backupIds])];if(!ids.length)return;
 const rows=await query<RowDataPacket>("SELECT id FROM hosts WHERE role='host' AND active=1 AND archived=0 AND id IN ("+ids.map(()=>'?').join(',')+")",ids);
 if(rows.length!==ids.length)throw Error('Penugasan hanya untuk host aktif.');
}
// Studio configuration is the sole source of live eligibility. Legacy schedules are retained but ignored.
export async function getStudioPlans(studios:StudioRules[],date:string){
 return new Map(studios.map(s=>[s.id,buildStudioPlan(s,date)]));
}
