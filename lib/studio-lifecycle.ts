import { getPool,type RowDataPacket } from './db';
import { ensureStudioConfig } from './studio-config-db';
import { ensureTiktokOrdersTable } from './tiktok-import';
import { ensureHostCenterTables } from './host-center-db';
import { mapStudio } from './mappers';
import { fail,ok } from './http';
import { withLiveMutation } from './live-mutation';
import type { Host } from './types';
export async function studioLifecycle(id:string,action:'archive'|'restore'|'delete',actor:Host,confirmation?:unknown){
 await ensureStudioConfig();
 // Ensure legacy optional history tables exist before starting the transaction.
 await ensureTiktokOrdersTable();await ensureHostCenterTables();
 return withLiveMutation(async()=>{
 const c=await getPool().getConnection();let committed=false;
 try{
 await c.beginTransaction();
 const [rows]=await c.query<RowDataPacket[]>('SELECT * FROM studios WHERE id=? FOR UPDATE',[id]);
 if(!rows.length)return fail('Studio tidak ditemukan.',404);
 const s=mapStudio(rows[0]);
 const [open]=await c.query<RowDataPacket[]>("SELECT id FROM sessions WHERE studio_id=? AND status IN ('berjalan','menunggu_hasil') LIMIT 1 FOR UPDATE",[id]);
 if(open.length)return fail('Selesaikan sesi live dan input hasil sebelum mengubah status studio.',409);
 if((s.campaigns??[]).some(c=>c.end===null||c.end>Date.now()))return fail('Akhiri campaign aktif atau terjadwal sebelum mengubah status studio.',409);
 if(action==='delete'){
 if((s.campaigns??[]).length)return fail('Studio memiliki riwayat campaign. Gunakan Arsipkan.',409);
 if(confirmation!==s.name)return fail('Nama konfirmasi studio tidak cocok.',400);
 // Protect all current/future direct studio references, including non-FK adjustments.
 const [refs]=await c.query<RowDataPacket[]>("SELECT DISTINCT TABLE_NAME name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND COLUMN_NAME='studio_id'");
 for(const r of refs){const name=String(r.name);if(!/^[a-zA-Z0-9_]+$/.test(name))throw Error('Invalid reference table');const [found]=await c.query<RowDataPacket[]>('SELECT 1 FROM `'+name+'` WHERE studio_id=? LIMIT 1 FOR UPDATE',[id]);if(found.length)return fail('Studio memiliki riwayat atau data terkait. Gunakan Arsipkan agar data tetap aman.',409);}
 const [audit]=await c.query<RowDataPacket[]>("SELECT id FROM audit_log WHERE ((entity_type='import') OR (entity_type='studio' AND action='session.excelImport')) AND entity_id=? LIMIT 1 FOR UPDATE",[id]);
 if(audit.length)return fail('Studio memiliki riwayat import. Gunakan Arsipkan.',409);
 await c.execute('DELETE FROM studios WHERE id=?',[id]);
 }else{
 if(action==='archive'&&s.archived)return fail('Studio sudah diarsipkan.',409);
 if(action==='restore'&&!s.archived)return fail('Studio tidak diarsipkan.',409);
 // Restore starts inactive; admin may activate it explicitly afterwards.
 await c.execute('UPDATE studios SET archived=?, active=0 WHERE id=?',[action==='archive'?1:0,id]);
 }
 await c.execute('INSERT INTO audit_log (at,actor_id,actor_name,action,entity_type,entity_id,summary,before_json,after_json) VALUES (?,?,?,?,?,?,?,?,?)',[Date.now(),actor.id,actor.name,'studio.'+action,'studio',id,(action==='delete'?'Hapus studio ':action==='archive'?'Arsipkan studio ':'Pulihkan studio ')+s.name,JSON.stringify(s),action==='delete'?null:JSON.stringify({archived:action==='archive',active:false})]);
 await c.commit();committed=true;return ok({archived:action==='archive',deleted:action==='delete'});
 }catch(e){console.error('[studio lifecycle]',e);return fail('Tindakan studio gagal. Tidak ada perubahan yang disimpan.',409);}
 finally{try{if(!committed)await c.rollback()}finally{c.release()}}
 });
}
