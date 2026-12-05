import bcrypt from 'bcryptjs';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { mkdtemp,rm } from 'node:fs/promises';
import path from 'node:path';
import { requireAdmin,ok,fail,readJson } from '@/lib/http';
import { query,type RowDataPacket } from '@/lib/db';
import { rateLimit,resetRateLimit } from '@/lib/rate-limit';
import { verifyTotp } from '@/lib/totp';
import { writeAudit } from '@/lib/audit';
import { archivePath,backupKey,callbackUrl,publicOrigin,readConfig,saveConfig,publicConfig,localEntries,entry,withBackupLock,prepareDir,validId,type BackupEntry } from '@/lib/backup-store';
import { connectUrl,testDrive,cloudEntries } from '@/lib/backup-drive';
import { makeBackup,retryUpload,restoreRecovery,obtainArchive,verifyArchive } from '@/lib/backup-engine';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){
 const a=await requireAdmin();if(a.error)return a.error;
 try{let keyReady=true;try{backupKey()}catch{keyReady=false}const c=await readConfig();return ok({settings:publicConfig(c),entries:keyReady?await localEntries():[],keyReady,callback:callbackUrl(),restoreEnabled:process.env.BACKUP_ALLOW_RESTORE==='1',serverTime:Date.now()});}
 catch(e){return fail(e instanceof Error?e.message:'Gagal memuat backup.',500)}
}
export async function POST(req:Request){
 const a=await requireAdmin();if(a.error)return a.error;
 const b=await readJson(req),action=b.action;
 try{
 if(req.headers.get('origin')!==publicOrigin())return fail('Origin tidak valid.',403);
 const key='backup-reauth:'+a.user.id;if(!rateLimit(key,5,15*60000).ok)return fail('Terlalu banyak percobaan. Coba lagi nanti.',429);
 const [u]=await query<RowDataPacket>('SELECT password_hash,totp_secret,totp_enabled_at,active FROM hosts WHERE id=?',[a.user.id]);
 if(!u?.active||typeof b.password!=='string'||b.password.length>256||!await bcrypt.compare(b.password,String(u.password_hash))||(u.totp_enabled_at&&!verifyTotp(String(u.totp_secret||''),String(b.totp||''))))return fail('Password atau kode 2FA tidak valid.',403);
 resetRateLimit(key);
 backupKey();
 return await withBackupLock(async()=>{
 const c=await readConfig();
 const audit=async(name:string,id:string,after?:unknown)=>writeAudit({actor:a.user,action:'backup.'+name,entityType:'backup',entityId:id,summary:'Backup database: '+name,after});
 const select=async():Promise<BackupEntry>=>{if(!validId(b.id))throw Error('ID backup tidak valid.');if(b.source==='drive'){const e=(await cloudEntries(c)).find(e=>e.id===b.id);if(!e)throw Error('Backup Drive tidak ditemukan.');return e}return entry(b.id)};
 if(action==='settings'){
 const folderId=typeof b.folderId==='string'?b.folderId.trim():'';if(folderId&&!/^[a-zA-Z0-9_-]{1,128}$/.test(folderId))throw Error('ID folder tidak valid.');
 const time=String(b.time||''),folder=typeof b.folderName==='string'?b.folderName.trim():'',client=typeof b.clientId==='string'?b.clientId.trim():'',secret=typeof b.clientSecret==='string'?b.clientSecret.trim():'';
 if(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time)||!folder||folder.length>100||client.length>250||secret.length>250||(client&&!/^[a-zA-Z0-9_.-]+\.apps\.googleusercontent\.com$/.test(client)))throw Error('Konfigurasi tidak valid.');
 if(client!==c.clientId||secret&&secret!==c.clientSecret||folder!==c.folderName||folderId!==c.folderId){c.refreshToken='';delete c.pending;c.drive=false;}
 c.folderId=folderId;
 c.clientSecret=client===c.clientId?(secret||c.clientSecret):secret;c.clientId=client;c.folderName=folder;c.daily=b.daily===true;c.time=time;c.beforeImport=b.beforeImport===true;c.drive=b.drive===true&&!!c.refreshToken&&!!c.folderId;await saveConfig(c);await audit('settings','settings',publicConfig(c));return ok({settings:publicConfig(c)});
 }
 if(action==='connect'){const url=await connectUrl(c,a.user.id);return ok({url});}
 if(action==='disconnect'){c.refreshToken='';c.drive=false;delete c.pending;await saveConfig(c);await audit('disconnect','settings');return ok();}
 if(action==='test'){await testDrive(c);return ok();}
 if(action==='cloud-list')return ok({entries:await cloudEntries(c)});
 if(action==='create'){const e=await makeBackup('manual',c);await audit('create',e.id,{bytes:e.bytes,uploaded:!!e.cloudId});return ok({entry:e});}
 if(action==='upload'){const e=await retryUpload(c,await entry(b.id));await audit('upload',e.id,{uploaded:!!e.cloudId});return ok({entry:e});}
 if(action==='verify'){const e=await select(),tmp=await mkdtemp(path.join(await prepareDir(),'.verify-'));try{await verifyArchive(await obtainArchive(c,e,tmp),e);await audit('verify',e.id);return ok()}finally{await rm(tmp,{recursive:true,force:true})}}
 if(action==='download'){const e=await entry(b.id);await verifyArchive(archivePath(e.id),e);await audit('download',e.id);return new Response(Readable.toWeb(createReadStream(archivePath(e.id))) as unknown as BodyInit,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+e.id+'.sql.gz.enc"','Content-Length':String(e.bytes),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})}
 if(action==='restore'){if(b.confirm!=='RESTORE')throw Error('Ketik RESTORE untuk konfirmasi.');const e=await select();const result=await restoreRecovery(c,e);await audit('restore',e.id,result);return ok({result});}
 return fail('Aksi tidak dikenal.');
 });
 }catch(e){return fail(e instanceof Error?e.message:'Proses backup gagal.',400)}
}
