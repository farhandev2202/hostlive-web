import { getPool, type RowDataPacket } from './db';
import { salesPopulation } from './business-orders';
import type { ContentScope } from './content-source';

export type OrderFilters = { source?: ContentScope; month: string; mode: 'all' | 'tms'; studioId: string; hostId: string; attribution: string; search: string; date: string; hour?: number; from?: string; to?: string; product?: string; store?: string; basis?: 'owner'|'actual'; ownerId?: string; actualHostId?: string; sessionId?: string; page: number; size: number };

export function buildOrderQuery(f: OrderFilters, now = Date.now()) {
  const where = [f.from && f.to ? 't.order_date BETWEEN ? AND ?' : 't.order_date LIKE ?'];
  const params: (string | number)[] = [now, ...(f.from && f.to ? [f.from,f.to] : [f.month + '%'])];
  const population=salesPopulation(f);
  if(population.source!=='all'&&!population.operational){where.push('t.source = ?');params.push(population.source);}
  if(population.operational&&f.source&&f.source!=='all'&&f.source!=='live')where.push('1=0');
  if (f.product !== undefined) {where.push('BINARY t.product_name = BINARY ?');params.push(f.product);}
  if (f.store !== undefined) {where.push('BINARY t.store_name = BINARY ?');params.push(f.store);}
  if (f.sessionId !== undefined) {where.push(f.sessionId ? 't.session_id = ?' : 't.session_id IS NULL');if(f.sessionId)params.push(f.sessionId);}
  if (f.mode === 'tms') where.push("LOWER(TRIM(t.payment_status)) = 'tidak memenuhi syarat'");
  if (f.studioId) { where.push('t.studio_id = ?'); params.push(f.studioId); }
  if (f.date) { where.push('t.order_date = ?'); params.push(f.date); }
  if (f.hour !== undefined) { where.push('FLOOR(MOD(t.order_at+25200000,86400000)/3600000) = ?'); params.push(f.hour); }
  if (f.search) {
    where.push("(LOCATE(?, t.order_id)>0 OR LOCATE(?, t.product_name)>0 OR LOCATE(?, t.store_name)>0)");
    params.push(f.search, f.search, f.search);
  }
  // Keep the persisted attribution separate from the actual recorded live window.
  const cte = `WITH candidates AS (
    SELECT t.*, st.name AS studio_name, s.id AS linked_id, s.host_id AS owner_id,
      s.host_name AS owner_name, s.slot_start AS session_start, s.slot_end AS session_end,
      s.started_at AS actual_start, s.ended_at AS actual_end, s.date AS session_date, s.status AS session_status,
      CASE WHEN s.id IS NOT NULL AND s.studio_id=t.studio_id AND s.cover_of IS NULL THEN 1 ELSE 0 END AS valid_link,
      (SELECT CASE WHEN COUNT(*)=1 THEN MIN(b.id) WHEN COUNT(*)>1 THEN '__ambiguous__' ELSE NULL END
       FROM sessions b WHERE b.cover_of=s.id AND b.studio_id=t.studio_id
       AND b.started_at<=t.order_at AND t.order_at<COALESCE(b.ended_at, CASE WHEN b.status='berjalan' THEN ? ELSE b.started_at END)
      ) AS backup_id
    FROM (${population.sql}) t LEFT JOIN studios st ON st.id=t.studio_id
    LEFT JOIN sessions s ON s.id=t.session_id
    WHERE ${where.join(' AND ')}
  ), classified AS (
    SELECT c.*, b.host_id AS backup_host_id, b.host_name AS backup_host_name,
      b.started_at AS backup_start, b.ended_at AS backup_end,
      CASE
        WHEN c.source<>'live' THEN 'not_applicable'
        WHEN c.session_id IS NULL THEN 'unmatched'
        WHEN c.valid_link=0 THEN 'invalid_link'
        WHEN c.backup_id='__ambiguous__' THEN 'ambiguous'
        WHEN b.id IS NOT NULL AND c.actual_end IS NOT NULL AND c.order_at>=c.actual_start AND c.order_at<c.actual_end AND b.ended_at IS NOT NULL THEN 'backup'
        WHEN b.id IS NOT NULL THEN 'ambiguous'
        WHEN c.actual_end IS NOT NULL AND c.order_at>=c.actual_start AND c.order_at<c.actual_end AND c.order_at<=? THEN 'actual'
        WHEN c.order_date=c.session_date AND FLOOR(MOD(c.order_at+25200000,86400000)/60000)>=c.session_start AND FLOOR(MOD(c.order_at+25200000,86400000)/60000)<c.session_end THEN 'slot'
        ELSE 'outside'
      END AS attribution
    FROM candidates c LEFT JOIN sessions b ON b.id=c.backup_id
  ), attributed AS (
    SELECT classified.*,
      CASE WHEN attribution='backup' THEN backup_host_id WHEN attribution='actual' THEN owner_id ELSE NULL END AS attributed_host_id,
      CASE WHEN attribution='backup' THEN backup_host_name WHEN attribution='actual' THEN owner_name ELSE NULL END AS attributed_host_name
    FROM classified
  )`;
  params.push(now);
  const filters: string[] = [];
  const hostColumn = f.basis === 'owner' ? 'CASE WHEN valid_link=1 THEN owner_id ELSE NULL END' : 'attributed_host_id';
  if (f.hostId === '__unknown__') filters.push('('+hostColumn+') IS NULL');
  else if (f.hostId) { filters.push('('+hostColumn+') = ?'); params.push(f.hostId); }
  for (const [value,column] of [[f.ownerId,'CASE WHEN valid_link=1 THEN owner_id ELSE NULL END'],[f.actualHostId,'attributed_host_id']]) {
    if (value==='__unknown__') filters.push('('+column+') IS NULL');
    else if(value) {filters.push('('+column+') = ?');params.push(value);}
  }
  if (f.attribution === 'confirmed') filters.push("attribution IN ('actual','backup')");
  else if (f.attribution) { filters.push('attribution = ?'); params.push(f.attribution); }
  return { cte, params, filter: filters.length ? ' WHERE ' + filters.join(' AND ') : '' };
}

export async function loadAdminOrders(f: OrderFilters) {
  const { cte, params, filter } = buildOrderQuery(f);
  const connection = await getPool().getConnection();
  try {
    // All counters and the page use one consistent read snapshot.
    await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await connection.query('START TRANSACTION READ ONLY');
    const [totalsRows] = await connection.query<RowDataPacket[]>(cte + ` SELECT COUNT(*) AS total,
      COALESCE(SUM(raw_gmv),0) AS raw_gmv, COALESCE(SUM(gmv),0) AS valid_gmv,
      COALESCE(SUM(CASE WHEN LOWER(TRIM(payment_status))='tidak memenuhi syarat' THEN 1 ELSE 0 END),0) AS tms,
      COALESCE(SUM(CASE WHEN LOWER(TRIM(payment_status))='tidak memenuhi syarat' THEN raw_gmv ELSE 0 END),0) AS tms_raw,
      COALESCE(SUM(CASE WHEN source='live' AND attributed_host_id IS NULL THEN 1 ELSE 0 END),0) AS unknown,
      COALESCE(SUM(CASE WHEN attribution='backup' THEN 1 ELSE 0 END),0) AS backups
      FROM attributed` + filter, params);
    const total = Number(totalsRows[0]?.total || 0);
    const page = Math.min(f.page, Math.max(1, Math.ceil(total / f.size)));
    const [rows] = await connection.query<RowDataPacket[]>(cte + ' SELECT * FROM attributed' + filter + ' ORDER BY order_at DESC, order_id DESC,line_key DESC LIMIT ? OFFSET ?', [...params, f.size, (page-1)*f.size]);
    const [groups] = await connection.query<RowDataPacket[]>(cte + ` SELECT attributed_host_id AS host_id, MAX(attributed_host_name) AS host_name,
      COUNT(*) AS orders, COALESCE(SUM(raw_gmv),0) AS raw_gmv,
      SUM(CASE WHEN attribution='slot' THEN 1 ELSE 0 END) AS slot_orders
      FROM attributed` + (filter?filter+" AND source='live'":" WHERE source='live'") + ' GROUP BY attributed_host_id ORDER BY orders DESC, host_id', params);
    await connection.commit();
    const t = totalsRows[0];
    return { page, size:f.size, totals:{total,rawGmv:Number(t.raw_gmv),validGmv:Number(t.valid_gmv),tms:Number(t.tms),tmsRaw:Number(t.tms_raw),unknown:Number(t.unknown),backups:Number(t.backups)},
      groups:groups.map(g=>({hostId:g.host_id as string|null,hostName:g.host_name as string|null,orders:Number(g.orders),rawGmv:Number(g.raw_gmv),slotOrders:Number(g.slot_orders)})),
      orders:rows.map(r=>({lineKey:String(r.line_key),sku:String(r.sku_id),source:String(r.source),legacy:Boolean(r.legacy),orderId:String(r.order_id),studioId:String(r.studio_id),studioName:String(r.studio_name||r.studio_id||(r.source==='live'?'Belum ditentukan':'—')),sessionId:r.session_id as string|null,orderAt:Number(r.order_at),orderDate:String(r.order_date),slotStart:Number(r.slot_start),productName:String(r.product_name),storeName:String(r.store_name),paymentStatus:String(r.payment_status),rawGmv:Number(r.raw_gmv),gmv:Number(r.gmv),commission:Number(r.commission),qty:r.qty==null?null:Number(r.qty),returnedQty:r.returned_qty==null?null:Number(r.returned_qty),ownerId:r.owner_id as string|null,ownerName:r.owner_name as string|null,hostId:r.attributed_host_id as string|null,hostName:r.attributed_host_name as string|null,attribution:String(r.attribution),sessionStart:r.session_start===null?null:Number(r.session_start),sessionEnd:r.session_end===null?null:Number(r.session_end),sessionDate:r.session_date as string|null,actualStart:r.actual_start===null?null:Number(r.actual_start),actualEnd:r.actual_end===null?null:Number(r.actual_end),backupStart:r.backup_start===null?null:Number(r.backup_start),backupEnd:r.backup_end===null?null:Number(r.backup_end)})),
    };
  } catch(e) { await connection.rollback(); throw e; } finally { connection.release(); }
}
