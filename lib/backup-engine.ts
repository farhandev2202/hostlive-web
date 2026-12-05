import { createCipheriv,createDecipheriv,createHash,randomBytes } from 'node:crypto';
import { createReadStream,createWriteStream } from 'node:fs';
import { mkdtemp,writeFile,readFile,stat,open,rename,unlink,rm,appendFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { Transform,Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip,createGunzip } from 'node:zlib';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { query,type RowDataPacket } from './db';
import { backupKey,prepareDir,archivePath,saveEntry,localEntries,readConfig,saveConfig,withBackupLock,pruneLocal,type BackupConfig,type BackupEntry,type BackupKind } from './backup-store';
import { uploadDrive,downloadDrive,cloudEntries } from './backup-drive';
const MAGIC=Buffer.from('HLBK01'),HEADER=18,TAG=16,MAX=256*1024*1024,MAX_SQL=1024*1024*1024;
const dbName=()=>{const n=process.env.DB_NAME||'hostlive';if(!/^[a-zA-Z0-9_]{1,48}$/.test(n))throw Error('Nama database tidak didukung.');return n};
const creds=()=>({host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||''});
function limit(max:number){let n=0;return new Transform({transform(chunk,_,cb){n+=chunk.length;cb(n>max?Error('Ukuran backup melewati batas.'):null,chunk)}})}
export async function fileDigest(file:string){const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest('hex')}
async function credentialFile(dir:string){const c=creds(),quote=(s:string)=>'"'+s.replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,'\\n').replace(/\r/g,'\\r')+'"';const f=path.join(dir,'mysql.cnf');await writeFile(f,'[client]\nprotocol=tcp\nhost='+quote(c.host)+'\nport='+c.port+'\nuser='+quote(c.user)+'\npassword='+quote(c.password)+'\n',{mode:0o600,flag:'wx'});return f}
function childProcess(bin:string,args:string[]){const child=spawn(bin,args,{shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']});child.stderr.resume();let finished=false;const done=new Promise<void>((resolve,reject)=>{child.once('error',()=>{finished=true;reject(Error('Program MySQL CLI tidak tersedia. Periksa konfigurasi server.'))});child.once('close',code=>{finished=true;code===0?resolve():reject(Error('Program MySQL gagal (kode '+code+'). Periksa izin dan versi MySQL.'))})});done.catch(()=>{});const timer=setTimeout(()=>{if(!finished)child.kill()},180000);done.finally(()=>clearTimeout(timer)).catch(()=>{});return {child,done}}
async function assertSupported(){const rows=await query<RowDataPacket>("SELECT TABLE_NAME,ENGINE,TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()");if(!rows.length||rows.some(r=>r.TABLE_TYPE!=='BASE TABLE'||r.ENGINE!=='InnoDB'))throw Error('Backup otomatis mendukung database tabel InnoDB tanpa view.');const [r]=await query<RowDataPacket>("SELECT (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE())+(SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE())+(SELECT COUNT(*) FROM information_schema.EVENTS WHERE EVENT_SCHEMA=DATABASE()) AS total");if(Number(r.total))throw Error('Database berisi trigger/routine/event; gunakan backup DBA.')}
export async function verifyArchive(file:string,e:BackupEntry,sqlFile?:string){
 const size=(await stat(file)).size;if(size!==e.bytes||size>MAX||size<=HEADER+TAG||await fileDigest(file)!==e.sha256)throw Error('Checksum backup tidak cocok.');
 const fh=await open(file,'r');const head=Buffer.alloc(HEADER),tag=Buffer.alloc(TAG);try{await fh.read(head,0,HEADER,0);await fh.read(tag,0,TAG,size-TAG)}finally{await fh.close()}
 if(!head.subarray(0,6).equals(MAGIC))throw Error('Format backup tidak valid.');
 const dec=createDecipheriv('aes-256-gcm',backupKey(),head.subarray(6));dec.setAAD(head);dec.setAuthTag(tag);
 const sink=sqlFile?createWriteStream(sqlFile,{mode:0o600,flags:'wx'}):new Writable({write(_c,_e,cb){cb()}});
 await pipeline(createReadStream(file,{start:HEADER,end:size-TAG-1}),dec,createGunzip(),limit(MAX_SQL),sink);
}
export async function makeBackup(kind:BackupKind,c:BackupConfig):Promise<BackupEntry>{
 backupKey();await assertSupported();const dir=await prepareDir(),tmp=await mkdtemp(path.join(dir,'.work-')),at=Date.now(),id='hl-'+at+'-'+randomBytes(8).toString('hex'),out=path.join(tmp,'backup.enc');
 try{
 const cnf=await credentialFile(tmp),iv=randomBytes(12),head=Buffer.concat([MAGIC,iv]),cipher=createCipheriv('aes-256-gcm',backupKey(),iv);cipher.setAAD(head);
 await writeFile(out,head,{mode:0o600,flag:'wx'});
 const {child,done}=childProcess(process.env.BACKUP_MYSQLDUMP||'mysqldump',['--defaults-file='+cnf,'--single-transaction','--quick','--skip-lock-tables','--no-tablespaces','--set-gtid-purged=OFF','--column-statistics=0','--hex-blob','--skip-add-drop-table','--skip-triggers','--default-character-set=utf8mb4',dbName()]);
 child.stdin.end();try{await Promise.all([pipeline(child.stdout,limit(MAX_SQL),createGzip({level:6}),cipher,limit(MAX-HEADER-TAG),createWriteStream(out,{flags:'a'})),done])}catch(e){child.kill();await done.catch(()=>{});throw e}
 await appendFile(out,cipher.getAuthTag());
 const e:BackupEntry={id,at,kind,bytes:(await stat(out)).size,sha256:await fileDigest(out)};await verifyArchive(out,e);
 await rename(out,archivePath(id));await saveEntry(e);
 if(c.drive){try{e.cloudId=await uploadDrive(c,e)}catch(e2){e.cloudError=e2 instanceof Error?e2.message:'Upload Drive gagal.'}await saveEntry(e)}
 return e;
 }finally{await rm(tmp,{recursive:true,force:true})}
}
export async function retryUpload(c:BackupConfig,e:BackupEntry){await verifyArchive(archivePath(e.id),e);try{e.cloudId=await uploadDrive(c,e);delete e.cloudError}catch(err){e.cloudError=err instanceof Error?err.message:'Upload gagal.'}await saveEntry(e);return e}
export async function obtainArchive(c:BackupConfig,e:BackupEntry,tmp:string){const local=(await localEntries()).find(x=>x.id===e.id&&x.sha256===e.sha256);if(local)return archivePath(local.id);const dest=path.join(tmp,'download.enc');await downloadDrive(c,e,dest);return dest}
export async function restoreRecovery(c:BackupConfig,e:BackupEntry){
 if(process.env.BACKUP_ALLOW_RESTORE!=='1')throw Error('Restore belum diaktifkan oleh pengelola server.');
 const dir=await prepareDir(),tmp=await mkdtemp(path.join(dir,'.restore-')),sql=path.join(tmp,'restore.sql');
 try{
 const file=await obtainArchive(c,e,tmp);await verifyArchive(file,e,sql);
 const pre=await makeBackup('pre-restore',c);if(c.drive&&!pre.cloudId)throw Error('Backup sebelum restore gagal diunggah. Restore dihentikan.');
 const recovery='hl_recovery_'+Date.now()+'_'+randomBytes(3).toString('hex');
 const conn=await mysql.createConnection(creds());try{await conn.query('CREATE DATABASE `'+recovery+'` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci')}finally{await conn.end()}
 try{
 const cnf=await credentialFile(tmp),{child,done}=childProcess(process.env.BACKUP_MYSQL||'mysql',['--defaults-file='+cnf,'--binary-mode','--local-infile=0','--default-character-set=utf8mb4','--database='+recovery]);child.stdout.resume();
 try{await Promise.all([pipeline(createReadStream(sql),child.stdin),done])}catch(err){child.kill();await done.catch(()=>{});throw err}
 const check=await mysql.createConnection({...creds(),database:recovery});try{const [rows]=await check.query<RowDataPacket[]>("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()");if(!rows.some(r=>r.TABLE_NAME==='hosts')||!rows.some(r=>r.TABLE_NAME==='sessions'))throw Error('Tabel inti tidak ditemukan.');for(const t of ['auth_sessions','login_challenges'])if(rows.some(r=>r.TABLE_NAME===t))await check.query('DELETE FROM `'+t+'`');return {database:recovery,tables:rows.length,preBackup:pre.id}}finally{await check.end()}
 }catch{throw Error('Restore tidak selesai. Database aktif tetap dipertahankan. Periksa database pemulihan '+recovery+' (mungkin parsial).')}
 }finally{await rm(tmp,{recursive:true,force:true})}
}
export async function runBackupTick(){
 return withBackupLock(async()=>{const c=await readConfig(),now=Date.now(),wib=new Date(now+7*3600000).toISOString(),date=wib.slice(0,10);c.lastTick=now;await saveConfig(c);if(!c.daily||wib.slice(11,16)<c.time)return {status:'skipped'};
 try{const existing=(await localEntries()).find(e=>e.kind==='daily'&&new Date(e.at+7*3600000).toISOString().slice(0,10)===date);const e=existing?(c.drive&&!existing.cloudId?await retryUpload(c,existing):existing):await makeBackup('daily',c);c.lastError=e.cloudError||'';await saveConfig(c);const all=await localEntries();if(c.drive&&all.some(x=>x.kind==='daily'&&x.cloudId&&now-x.at>30*86400000)){try{await pruneLocal(all,await cloudEntries(c))}catch{/* retain local copies when Drive cannot be verified */}}return {status:e.cloudError?'upload-failed':'ok',id:e.id}}catch(e){c.lastError=e instanceof Error?e.message:'Backup gagal.';await saveConfig(c);throw e}
 })
}
export async function backupBeforeImport(){
 const c=await readConfig();if(!c.beforeImport)return;
 await withBackupLock(async()=>{const latest=await readConfig();if(!latest.beforeImport)return;const e=await makeBackup('pre-import',latest);if(latest.drive&&!e.cloudId)throw Error('Backup sebelum import gagal diunggah. Import dihentikan.');})
}
