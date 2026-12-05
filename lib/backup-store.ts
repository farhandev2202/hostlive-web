import { createCipheriv,createDecipheriv,randomBytes,createHash } from 'node:crypto';
import { mkdir,readFile,writeFile,rename,readdir,unlink,stat } from 'node:fs/promises';
import path from 'node:path';
import { getPool } from './db';
import type { RowDataPacket } from 'mysql2/promise';

export type BackupKind='manual'|'daily'|'pre-import'|'pre-restore';
export type BackupEntry={id:string;at:number;kind:BackupKind;bytes:number;sha256:string;cloudId?:string;cloudError?:string};
export type BackupConfig={daily:boolean;time:string;beforeImport:boolean;drive:boolean;folderName:string;clientId:string;clientSecret:string;refreshToken:string;folderId:string;lastTick:number;lastError:string;pending?:{hash:string;verifier:string;actor:string;expires:number}};
const defaults:BackupConfig={daily:false,time:'00:00',beforeImport:false,drive:false,folderName:'Hostlive Backups',clientId:'',clientSecret:'',refreshToken:'',folderId:'',lastTick:0,lastError:''};
export const directory=()=>path.resolve(process.env.BACKUP_DIR||path.join(process.cwd(),'.hostlive-backups'));
export function backupKey(){const k=process.env.BACKUP_KEY||'';if(!/^[a-fA-F0-9]{64}$/.test(k))throw Error('BACKUP_KEY server belum dikonfigurasi.');return Buffer.from(k,'hex')}
export async function prepareDir(){await mkdir(directory(),{recursive:true,mode:0o700});return directory()}
export function seal(value:unknown){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',backupKey(),iv),b=Buffer.concat([c.update(JSON.stringify(value),'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),b])}
function unseal(b:Buffer){const c=createDecipheriv('aes-256-gcm',backupKey(),b.subarray(0,12));c.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([c.update(b.subarray(28)),c.final()]).toString('utf8'))}
async function atomicWrite(file:string,b:Buffer){const dir=await prepareDir(),tmp=path.join(dir,'.'+randomBytes(12).toString('hex')+'.tmp');try{await writeFile(tmp,b,{flag:'wx',mode:0o600});await rename(tmp,path.join(dir,file))}finally{await unlink(tmp).catch(()=>{})}}
export async function readConfig():Promise<BackupConfig>{try{return {...defaults,...unseal(await readFile(path.join(directory(),'settings.enc')))}}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {...defaults};throw Error('Pengaturan backup tidak bisa dibaca. Periksa kunci enkripsi.')}}
export async function saveConfig(c:BackupConfig){await atomicWrite('settings.enc',seal(c))}
export const validId=(v:unknown):v is string=>typeof v==='string'&&/^hl-[0-9]{13}-[a-f0-9]{16}$/.test(v);
export function archivePath(id:string){if(!validId(id))throw Error('ID backup tidak valid.');return path.join(directory(),id+'.sql.gz.enc')}
export async function saveEntry(e:BackupEntry){if(!validId(e.id))throw Error('ID tidak valid.');await atomicWrite(e.id+'.meta',seal(e))}
export async function localEntries():Promise<BackupEntry[]>{const dir=await prepareDir();const names=await readdir(dir);const list:BackupEntry[]=[];for(const n of names){if(!n.endsWith('.meta')||!validId(n.slice(0,-5)))continue;try{const e=unseal(await readFile(path.join(dir,n))) as BackupEntry;if(e.id!==n.slice(0,-5))continue;const s=await stat(archivePath(e.id));if(s.isFile()&&s.size===e.bytes)list.push(e)}catch{/* invalid entries never offered for restore */}}return list.sort((a,b)=>b.at-a.at)}
export async function entry(id:unknown){if(!validId(id))throw Error('ID backup tidak valid.');const e=(await localEntries()).find(e=>e.id===id);if(!e)throw Error('Backup lokal tidak ditemukan.');return e}
export function publicConfig(c:BackupConfig){return {daily:c.daily,time:c.time,beforeImport:c.beforeImport,drive:c.drive,folderName:c.folderName,folderId:c.folderId,clientId:c.clientId,hasSecret:!!c.clientSecret,connected:!!c.refreshToken&&!!c.folderId,lastTick:c.lastTick,lastError:c.lastError}}
export function publicOrigin(){const raw=process.env.BACKUP_PUBLIC_ORIGIN||'http://127.0.0.1:3000';const u=new URL(raw);if(u.pathname!=='/'||u.search||u.hash||u.username||u.password||!(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))throw Error('BACKUP_PUBLIC_ORIGIN harus origin HTTPS atau localhost.');return u.origin}
export const callbackUrl=()=>publicOrigin()+'/api/admin/backup/callback';
export async function withBackupLock<T>(fn:()=>Promise<T>):Promise<T>{
 const c=await getPool().getConnection();const name='hl-backup:'+createHash('sha256').update(process.env.DB_NAME||'hostlive').digest('hex').slice(0,40);let acquired=false,healthy=true;
 try{const [r]=await c.query<RowDataPacket[]>('SELECT GET_LOCK(?,0) AS got',[name]);acquired=Number(r[0]?.got)===1;if(!acquired)throw Error('Proses backup lain sedang berjalan.');return await fn()}finally{if(acquired)try{await c.query('SELECT RELEASE_LOCK(?)',[name])}catch{healthy=false;c.destroy()}if(healthy)c.release()}
}
export async function pruneLocal(entries:BackupEntry[],cloud:BackupEntry[],now=Date.now()){
 const keepMonthly=new Set<string>();for(const e of entries){const age=now-e.at,month=new Date(e.at+7*3600000).toISOString().slice(0,7);if(e.kind==='daily'&&age<=366*86400000&&!keepMonthly.has(month)){keepMonthly.add(month);continue}if(e.kind==='daily'&&age>30*86400000&&e.cloudId&&cloud.some(x=>x.cloudId===e.cloudId&&x.sha256===e.sha256&&x.bytes===e.bytes)){await unlink(archivePath(e.id));await unlink(path.join(directory(),e.id+'.meta'));}}
}
