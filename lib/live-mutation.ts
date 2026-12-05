import { createHash } from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { getPool } from './db';
import { fail } from './http';

// Serialize live actions across browser tabs and server instances sharing the database.
export async function withLiveMutation<T extends Response>(task:()=>Promise<T>):Promise<T|Response>{
 const c=await getPool().getConnection();
 const lock='hostlive:'+createHash('sha256').update(process.env.DB_NAME||'hostlive').digest('hex').slice(0,40)+':live';
 let acquired=false;
 try{
  const [r]=await c.query<RowDataPacket[]>('SELECT GET_LOCK(?,0) AS acquired',[lock]);
  acquired=Number(r[0]?.acquired)===1;
  if(!acquired)return fail('Tindakan sesi lain sedang diproses. Muat ulang dan coba lagi.',409);
  return await task();
 }finally{
  let released=true;
  if(acquired){try{await c.query('SELECT RELEASE_LOCK(?)',[lock])}catch{released=false;c.destroy();}}
  if(released)c.release();
 }
}
