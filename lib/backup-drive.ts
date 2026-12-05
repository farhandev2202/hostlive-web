import { createHash,randomBytes } from 'node:crypto';
import { readFile,stat,writeFile,unlink } from 'node:fs/promises';
import { createReadStream,createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { archivePath,callbackUrl,readConfig,saveConfig,type BackupConfig,type BackupEntry,validId } from './backup-store';
const scope='https://www.googleapis.com/auth/drive.file';
const api='https://www.googleapis.com/drive/v3/files';
const MAX=256*1024*1024;
async function request(url:string,options:RequestInit={},timeout=30000){
 const r=await fetch(url,{...options,signal:AbortSignal.timeout(timeout),redirect:'error'});
 if(!r.ok)throw Error('Google Drive menolak permintaan (HTTP '+r.status+'). Periksa koneksi, izin, dan kuota.');
 return r;
}
async function token(c:BackupConfig,params:Record<string,string>){
 const r=await request('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.clientId,client_secret:c.clientSecret,...params})});
 const data=await r.json();if(typeof data.access_token!=='string')throw Error('Token Google tidak tersedia.');return data as {access_token:string;refresh_token?:string;scope?:string};
}
async function access(c:BackupConfig){if(!c.refreshToken||!c.folderId)throw Error('Google Drive belum terhubung.');return (await token(c,{grant_type:'refresh_token',refresh_token:c.refreshToken})).access_token}
const auth=(t:string)=>({Authorization:'Bearer '+t});
export async function connectUrl(c:BackupConfig,actor:string){
 if(!c.clientId||!c.clientSecret)throw Error('Simpan Client ID dan Client Secret terlebih dahulu.');
 const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url');
 c.pending={hash:createHash('sha256').update(state).digest('hex'),verifier,actor,expires:Date.now()+10*60000};await saveConfig(c);
 const params=new URLSearchParams({client_id:c.clientId,redirect_uri:callbackUrl(),response_type:'code',scope,access_type:'offline',prompt:'consent',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
 return 'https://accounts.google.com/o/oauth2/v2/auth?'+params;
}
export async function completeConnect(actor:string,state:string,code:string){
 const c=await readConfig(),p=c.pending;
 if(!p||p.actor!==actor||p.expires<Date.now()||p.hash!==createHash('sha256').update(state).digest('hex'))throw Error('Otorisasi sudah tidak valid.');
 delete c.pending;await saveConfig(c);
 const t=await token(c,{grant_type:'authorization_code',code,redirect_uri:callbackUrl(),code_verifier:p.verifier});
 if(!t.refresh_token||!t.scope?.split(' ').includes(scope))throw Error('Izin Drive offline tidak diberikan.');
 let folderId=c.folderId;
 if(folderId){const r=await request(api+'/'+encodeURIComponent(folderId)+'?fields=id,trashed,mimeType',{headers:auth(t.access_token)});const f=await r.json();if(f.trashed||f.mimeType!=='application/vnd.google-apps.folder')throw Error('Folder lama tidak dapat digunakan.');}
 else{const folder=await request(api+'?fields=id',{method:'POST',headers:{...auth(t.access_token),'Content-Type':'application/json'},body:JSON.stringify({name:c.folderName,mimeType:'application/vnd.google-apps.folder'})});const f=await folder.json();if(typeof f.id!=='string')throw Error('Folder Drive gagal dibuat.');folderId=f.id;}
 c.refreshToken=t.refresh_token;c.folderId=folderId;c.drive=true;await saveConfig(c);
}
export async function testDrive(c:BackupConfig){const t=await access(c);const r=await request(api+'/'+encodeURIComponent(c.folderId)+'?fields=id,trashed,mimeType',{headers:auth(t)});const f=await r.json();if(f.trashed||f.mimeType!=='application/vnd.google-apps.folder')throw Error('Folder backup tidak tersedia.')}
export async function cloudEntries(c:BackupConfig){
 const t=await access(c),list:BackupEntry[]=[];let page='';
 do{
 const params=new URLSearchParams({q:"'"+c.folderId.replace(/[^a-zA-Z0-9_-]/g,'')+"' in parents and trashed=false",fields:'nextPageToken,files(id,name,size,appProperties)',pageSize:'1000',...(page?{pageToken:page}:{})});
 const r=await request(api+'?'+params,{headers:auth(t)}),data=await r.json();
 for(const f of data.files||[]){const p=f.appProperties||{},id=String(p.hostliveId||'');if(!validId(id)||f.name!==id+'.sql.gz.enc'||!/^([a-f0-9]{64})$/.test(p.sha256||'')||!['manual','daily','pre-import','pre-restore'].includes(p.kind)||Number(f.size)>MAX)continue;list.push({id,at:Number(id.slice(3,16)),kind:p.kind,bytes:Number(f.size),sha256:p.sha256,cloudId:String(f.id)});}
 page=typeof data.nextPageToken==='string'?data.nextPageToken:'';
 }while(page&&list.length<10000);
 return list.sort((a,b)=>b.at-a.at);
}
export async function uploadDrive(c:BackupConfig,e:BackupEntry){
 const t=await access(c);const existing=(await cloudEntries(c)).find(x=>x.id===e.id&&x.sha256===e.sha256&&x.bytes===e.bytes);if(existing)return existing.cloudId!;
 const size=(await stat(archivePath(e.id))).size;if(size!==e.bytes||size>MAX)throw Error('Ukuran backup tidak valid.');
 const start=await request('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size,md5Checksum',{method:'POST',headers:{...auth(t),'Content-Type':'application/json','X-Upload-Content-Type':'application/octet-stream','X-Upload-Content-Length':String(size)},body:JSON.stringify({name:e.id+'.sql.gz.enc',parents:[c.folderId],appProperties:{hostliveId:e.id,sha256:e.sha256,kind:e.kind}})});
 const loc=start.headers.get('location');if(!loc)throw Error('Google tidak memberikan sesi upload.');const u=new URL(loc);if(u.protocol!=='https:'||u.hostname!=='www.googleapis.com')throw Error('Alamat upload tidak valid.');
 const r=await request(loc,{method:'PUT',headers:{...auth(t),'Content-Type':'application/octet-stream','Content-Length':String(size)},body:Readable.toWeb(createReadStream(archivePath(e.id))) as unknown as BodyInit,duplex:'half'} as RequestInit,180000);
 const f=await r.json();if(typeof f.id!=='string'||Number(f.size)!==size)throw Error('Verifikasi ukuran upload gagal.');return f.id as string;
}
export async function downloadDrive(c:BackupConfig,e:BackupEntry,dest:string){
 const t=await access(c);if(!e.cloudId)throw Error('Backup Drive tidak ditemukan.');
 const r=await request(api+'/'+encodeURIComponent(e.cloudId)+'?alt=media',{headers:auth(t)},180000);
 if(!r.body)throw Error('Data Drive tidak tersedia.');
 let bytes=0;const stream=Readable.fromWeb(r.body as any);stream.on('data',chunk=>{bytes+=chunk.length;if(bytes>e.bytes||bytes>MAX)stream.destroy(Error('Ukuran unduhan tidak valid.'))});
 try{await pipeline(stream,createWriteStream(dest,{flags:'wx',mode:0o600}));if(bytes!==e.bytes)throw Error('Ukuran unduhan berbeda.')}catch(e){await unlink(dest).catch(()=>{});throw e}
}
