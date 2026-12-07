import { requireAdmin,ok,fail } from '@/lib/http';
import { isContentScope } from '@/lib/content-source';
import { isValidDate,jakartaMonth } from '@/lib/time';
import { isValidId } from '@/lib/validate';
import { loadSalesAnalytics,type SalesFilters,type Dimension } from '@/lib/sales-analytics';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:Request){
 const auth=await requireAdmin();if(auth.error)return auth.error;
 const q=new URL(req.url).searchParams;
 const source=q.get('source')??'all';if(!isContentScope(source))return fail('Jenis konten tidak valid.',400);
 const from=q.get('from')||'',to=q.get('to')||'',studioId=q.get('studioId')||'',hostId=q.get('hostId')||'';
 const basis=q.get('basis')||'owner',dimension=q.get('dimension')||'overview',sort=q.get('sort')||'gmv';
 const product=q.get('product')??undefined,store=q.get('store')??undefined;
 const page=Number(q.get('page')||1),size=Number(q.get('size')||25);
 if(!isValidDate(from)||!isValidDate(to)||from>to||Date.parse(to)-Date.parse(from)>365*86400000||
 (studioId&&!isValidId(studioId))||(hostId&&hostId!=='__unknown__'&&!isValidId(hostId))||
 !['owner','actual'].includes(basis)||!['overview','host','product','store','studio','tms','history','product_host'].includes(dimension)||
 !['gmv','orders','tms','date'].includes(sort)||!Number.isInteger(page)||page<1||page>1000000||![10,25,50,100].includes(size)||
 (product!==undefined&&product.length>255)||(store!==undefined&&store.length>120)||
 (['history','product_host'].includes(dimension)&& (product===undefined||store===undefined)))return fail('Filter analitik tidak valid. Maksimal 366 hari.',400);
 try{return ok(await loadSalesAnalytics({month:jakartaMonth(),mode:'all',source,from,to,studioId,hostId,basis:basis as SalesFilters['basis'],dimension:dimension as Dimension,sort:sort as SalesFilters['sort'],product,store,attribution:'',date:'',search:(q.get('search')||'').trim().slice(0,150),page,size}));}
 catch(e){console.error('Sales analytics:',e);return fail('Gagal memuat analitik penjualan.',500);}
}
