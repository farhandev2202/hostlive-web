import sharp from 'sharp';
import type { RowDataPacket } from 'mysql2/promise';
import { requireUser,ok,fail } from '@/lib/http';
import { query,execute } from '@/lib/db';
import { ensureHostCenterTables } from '@/lib/host-center-db';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const MAX=3*1024*1024;
export async function GET(){
 const a=await requireUser();if(a.error)return a.error;
 await ensureHostCenterTables();
 const [row]=await query<RowDataPacket>('SELECT photo FROM host_avatars WHERE host_id=?',[a.user.id]);
 if(!row)return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
 return new Response(new Uint8Array(row.photo),{headers:{'Content-Type':'image/webp','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
export async function POST(req:Request){
 const a=await requireUser();if(a.error)return a.error;
 if(Number(req.headers.get('content-length')||0)>MAX+65536)return fail('Maksimal 3 MB.',413);
 try{
 const fd=await req.formData(),file=fd.get('photo');
 if(!(file instanceof File)||!file.size||file.size>MAX||!['image/jpeg','image/png','image/webp'].includes(file.type))return fail('Pilih JPG, PNG atau WebP maksimal 3 MB.',400);
 const input=Buffer.from(await file.arrayBuffer()),image=sharp(input,{limitInputPixels:16000000,failOn:'error'});
 const metadata=await image.metadata();
 if(!metadata.format||!['jpeg','png','webp'].includes(metadata.format)||Number(metadata.pages||1)>1)return fail('Format gambar tidak didukung.',400);
 const photo=await image.rotate().resize(384,384,{fit:'cover',position:'centre'}).webp({quality:82}).toBuffer();
 await ensureHostCenterTables();
 await execute('INSERT INTO host_avatars(host_id,photo,updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE photo=VALUES(photo),updated_at=VALUES(updated_at)',[a.user.id,photo,Date.now()]);
 return ok();
 }catch{return fail('Foto tidak dapat diproses. Pilih gambar yang valid.',400);}
}
export async function DELETE(){
 const a=await requireUser();if(a.error)return a.error;
 await ensureHostCenterTables();await execute('DELETE FROM host_avatars WHERE host_id=?',[a.user.id]);return ok();
}
