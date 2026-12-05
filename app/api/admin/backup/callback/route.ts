import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/http';
import { completeConnect } from '@/lib/backup-drive';
import { publicOrigin,withBackupLock } from '@/lib/backup-store';
import { writeAudit } from '@/lib/audit';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:Request){
 const a=await requireAdmin();if(a.error)return a.error;
 const redirect=(status:string)=>NextResponse.redirect(publicOrigin()+'/dashboard/backup?drive='+status);
 try{const p=new URL(req.url).searchParams,state=p.get('state'),code=p.get('code');if(!state||!code||p.has('error'))return redirect('failed');await withBackupLock(()=>completeConnect(a.user.id,state,code));await writeAudit({actor:a.user,action:'backup.connect',entityType:'backup',entityId:'settings',summary:'Google Drive terhubung'});return redirect('connected')}catch{return redirect('failed')}
}
