import { query,execute,type RowDataPacket } from './db';
import { buildStudioPlan,type StudioRules,type StudioConfig } from './studio-config';
import {availableAdaptivePlan,type OccupiedSession} from './studio-adaptive';
import {campaignDay} from './studio-work-options';
let ready:Promise<void>|undefined;
export function ensureStudioConfig(){if(!ready)ready=(async()=>{const rows=await query<RowDataPacket>("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='studios' AND COLUMN_NAME IN ('config_json','archived','campaigns_json')");for(const [name,ddl] of [['config_json','ALTER TABLE studios ADD COLUMN config_json JSON NULL'],['archived','ALTER TABLE studios ADD COLUMN archived TINYINT(1) NOT NULL DEFAULT 0'],['campaigns_json','ALTER TABLE studios ADD COLUMN campaigns_json JSON NULL']])if(!rows.some(r=>r.COLUMN_NAME===name))try{await execute(ddl)}catch(e){if((e as {code?:string}).code!=='ER_DUP_FIELDNAME')throw e}})().catch(e=>{ready=undefined;throw e});return ready}
export async function validateAssignedHosts(c:StudioConfig){
 const ids=[...new Set([...c.assignments.map(a=>a.hostId),...c.backupIds])];if(!ids.length)return;
 const rows=await query<RowDataPacket>("SELECT id FROM hosts WHERE role='host' AND active=1 AND archived=0 AND id IN ("+ids.map(()=>'?').join(',')+")",ids);
 if(rows.length!==ids.length)throw Error('Penugasan hanya untuk host aktif.');
}
// Studio configuration is the sole source of live eligibility. Legacy schedules are retained but ignored.
export async function getStudioPlans(studios:StudioRules[],date:string){
 const adaptive=studios.filter(s=>!campaignDay(s,date)&&s.dailyOperation?.date===date&&s.dailyOperation.enabled);
 const rows=adaptive.length?await query<RowDataPacket>('SELECT studio_id,date,slot_start,slot_end,ended_at,status,flexible_session FROM sessions WHERE date=? AND cover_of IS NULL AND studio_id IN ('+adaptive.map(()=>'?').join(',')+')',[date,...adaptive.map(s=>s.id)]):[];
 const occupied=(id:string):OccupiedSession[]=>rows.filter(r=>r.studio_id===id).map(r=>({date:String(r.date),slotStart:Number(r.slot_start),slotEnd:Number(r.slot_end),endedAt:r.ended_at==null?null:Number(r.ended_at),status:String(r.status),flexible:!!r.flexible_session}));
 return new Map(studios.map(s=>[s.id,!campaignDay(s,date)&&s.dailyOperation?.date===date&&s.dailyOperation.enabled?availableAdaptivePlan(s.dailyOperation,date,occupied(s.id)):buildStudioPlan(s,date)]));
}
