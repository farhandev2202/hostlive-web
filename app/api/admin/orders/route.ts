import { requireAdmin, ok, fail } from '@/lib/http';
import { isContentScope } from '@/lib/content-source';
import { jakartaMonth, isValidMonth, isValidDate } from '@/lib/time';
import { isValidId } from '@/lib/validate';
import { loadAdminOrders, type OrderFilters } from '@/lib/admin-orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const q = new URL(req.url).searchParams;
  const month = q.get('month') || jakartaMonth();
  const mode = q.get('mode') || 'all';
  const source=q.get('source')??'all';if(!isContentScope(source))return fail('Jenis konten tidak valid.',400);
  const studioId = q.get('studioId') || '';
  const hostId = q.get('hostId') || '';
  const attribution = q.get('attribution') || '';
  const date = q.get('date') || '';
  const from=q.get('from')||undefined,to=q.get('to')||undefined;
  const product=q.get('product')??undefined,store=q.get('store')??undefined,sessionId=q.get('sessionId')??undefined;
  const basis=q.get('basis')||'actual',ownerId=q.get('ownerId')||'',actualHostId=q.get('actualHostId')||'';
  const hourRaw = q.get('hour');
  const hour = hourRaw === null || hourRaw === '' ? undefined : Number(hourRaw);
  const page = Number(q.get('page') || 1);
  const size = Number(q.get('size') || 25);
  if (!isValidMonth(month) || !['all','tms'].includes(mode) || (date && (!isValidDate(date) || (from&&to ? date<from||date>to : !date.startsWith(month)))) ||
    ((from||to) && (!from||!to||!isValidDate(from)||!isValidDate(to)||from>to||Date.parse(to)-Date.parse(from)>365*86400000)) ||
    !['owner','actual'].includes(basis) || [ownerId,actualHostId,sessionId||''].some(v=>v&&v!=='__unknown__'&&!isValidId(v)) || (product!==undefined&&product.length>255)||(store!==undefined&&store.length>120) ||
    (studioId && !isValidId(studioId)) || (hostId && hostId!=='__unknown__' && !isValidId(hostId)) ||
    (attribution && !['unmatched','invalid_link','ambiguous','actual','backup','slot','outside','confirmed','not_applicable'].includes(attribution)) ||
    (hour !== undefined && (!Number.isInteger(hour) || hour < 0 || hour > 23)) || !Number.isInteger(page) || page<1 || page>1000000 || ![10,25,50,100].includes(size)) return fail('Filter transaksi tidak valid.',400);
  try {
    return ok(await loadAdminOrders({month,source,mode:mode as OrderFilters['mode'],studioId,hostId,attribution,date,hour,from,to,product,store,basis:basis as OrderFilters['basis'],ownerId,actualHostId,sessionId,page,size,search:(q.get('search')||'').trim().slice(0,150)}));
  } catch (e) {
    console.error('Admin orders:', e);
    return fail('Gagal memuat transaksi TikTok.',500);
  }
}
