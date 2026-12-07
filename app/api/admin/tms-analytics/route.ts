import { requireAdmin, ok, fail } from '@/lib/http';
import {isContentScope} from '@/lib/content-source';
import { jakartaMonth, isValidMonth } from '@/lib/time';
import { isValidId } from '@/lib/validate';
import { loadTmsAnalytics } from '@/lib/tms-analytics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req:Request) {
  const auth=await requireAdmin();
  if(auth.error)return auth.error;
  const q=new URL(req.url).searchParams;
  const month=q.get('month')||jakartaMonth(),studioId=q.get('studioId')||'',hostId=q.get('hostId')||'',attribution=q.get('attribution')||'';
  const source=q.get('source')??'all';if(!isContentScope(source))return fail('Jenis konten tidak valid.',400);
  if(!isValidMonth(month)||(studioId&&!isValidId(studioId))||(hostId&&hostId!=='__unknown__'&&!isValidId(hostId))||
     !['','confirmed','actual','backup','slot','unmatched','invalid_link','ambiguous','outside'].includes(attribution))return fail('Filter analitik tidak valid.',400);
  try{return ok(await loadTmsAnalytics({month,source,studioId,hostId,attribution}));}
  catch(e){console.error('TMS analytics:',e);return fail('Gagal memuat analitik TMS.',500);}
}
