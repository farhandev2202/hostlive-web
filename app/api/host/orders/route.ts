import type { RowDataPacket } from 'mysql2/promise';
import { requireUser, ok, fail } from '@/lib/http';
import { query } from '@/lib/db';
import { jakartaMonth, isValidMonth } from '@/lib/time';
import { isValidId } from '@/lib/validate';
import { ensureTiktokOrdersTable } from '@/lib/tiktok-import';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface HostOrderItem {
  orderId: string;
  orderAt: number;
  orderDate: string;
  slotStart: number;
  studioName: string;
  storeName: string;
  productName: string;
  paymentStatus: string;
  rawGmv: number;
  gmv: number;
  commission: number;
  commissionSource: string;
  qty: number;
  returnedQty: number;
}

export interface StoreBreakdown {
  storeName: string;
  orders: number;
  qty: number;
  gmv: number;
  commission: number;
}

export interface ProductBreakdown {
  productName: string;
  storeName: string;
  orders: number;
  qty: number;
  gmv: number;
  commission: number;
}

export interface TmsProductBreakdown {
  productName: string;
  storeName: string;
  tmsOrders: number;
  tmsRawGmv: number;
}

export interface HostOrderAdjustment {
  orderId: string;
  orderDate: string;
  orderMonth: string;
  detectedMonth: string;
  storeName: string;
  productName: string;
  prevStatus: string;
  newStatus: string;
  prevGmv: number;
  newGmv: number;
  gapGmv: number;
  prevCommission: number;
  newCommission: number;
  detectedAt: number;
}

export async function GET(req: Request) {
  const r = await requireUser();
  if (r.error) return r.error;

  const url = new URL(req.url);
  const month = url.searchParams.get('month') || jakartaMonth();
  if (!isValidMonth(month)) return fail('Bulan tidak valid.', 400);

  const reqHostId = url.searchParams.get('hostId');
  const targetHostId =
    (r.user.role === 'admin' || r.user.role === 'owner') && reqHostId && isValidId(reqHostId) ? reqHostId : r.user.id;

  try {
    await ensureTiktokOrdersTable();
    const rows = await query<RowDataPacket>(
      `SELECT
         t.order_id, t.order_at, t.order_date, t.slot_start,
         t.store_name, t.product_name, t.payment_status,
         t.raw_gmv, t.gmv, t.commission, t.commission_source, t.qty, t.returned_qty,
         s.studio_name
       FROM tiktok_orders t
       INNER JOIN sessions s ON s.id = t.session_id
       WHERE s.host_id = ? AND t.order_date LIKE ?
       ORDER BY t.order_at DESC
       LIMIT 500`,
      [targetHostId, `${month}%`],
    );

    const orders: HostOrderItem[] = rows.map((row) => ({
      orderId: String(row.order_id),
      orderAt: Number(row.order_at),
      orderDate: String(row.order_date),
      slotStart: Number(row.slot_start),
      studioName: String(row.studio_name || ''),
      storeName: String(row.store_name || '-'),
      productName: String(row.product_name || '-'),
      paymentStatus: String(row.payment_status || ''),
      rawGmv: Number(row.raw_gmv || row.gmv || 0),
      gmv: Number(row.gmv || 0),
      commission: Number(row.commission || 0),
      commissionSource: String(row.commission_source || 'none'),
      qty: Number(row.qty || 1),
      returnedQty: Number(row.returned_qty || 0),
    }));

    const storeMap = new Map<string, StoreBreakdown>();
    const productMap = new Map<string, ProductBreakdown>();
    const tmsMap = new Map<string, TmsProductBreakdown>();

    for (const o of orders) {
      const sKey = o.storeName || 'Lainnya';
      const pKey = `${o.productName}|${sKey}`;

      if (o.paymentStatus.toLowerCase() === 'tidak memenuhi syarat') {
        const tm = tmsMap.get(pKey) || {
          productName: o.productName,
          storeName: sKey,
          tmsOrders: 0,
          tmsRawGmv: 0,
        };
        tm.tmsOrders += 1;
        tm.tmsRawGmv += o.rawGmv;
        tmsMap.set(pKey, tm);
        continue;
      }

      const st = storeMap.get(sKey) || { storeName: sKey, orders: 0, qty: 0, gmv: 0, commission: 0 };
      st.orders += 1;
      st.qty += o.qty;
      st.gmv += o.gmv;
      st.commission += o.commission;
      storeMap.set(sKey, st);

      const pr = productMap.get(pKey) || {
        productName: o.productName,
        storeName: sKey,
        orders: 0,
        qty: 0,
        gmv: 0,
        commission: 0,
      };
      pr.orders += 1;
      pr.qty += o.qty;
      pr.gmv += o.gmv;
      pr.commission += o.commission;
      productMap.set(pKey, pr);
    }

    let adjustments: HostOrderAdjustment[] = [];
    try {
      const adjRows = await query<RowDataPacket>(
        `SELECT order_id, order_date, order_month, detected_month, store_name, product_name,
                prev_status, new_status, prev_gmv, new_gmv, gap_gmv,
                prev_commission, new_commission, detected_at
         FROM order_adjustments
         WHERE host_id = ? AND (order_month = ? OR detected_month = ?)
         ORDER BY detected_at DESC`,
        [targetHostId, month, month],
      );
      adjustments = adjRows.map((a) => ({
        orderId: String(a.order_id),
        orderDate: String(a.order_date),
        orderMonth: String(a.order_month),
        detectedMonth: String(a.detected_month),
        storeName: String(a.store_name || '-'),
        productName: String(a.product_name || '-'),
        prevStatus: String(a.prev_status),
        newStatus: String(a.new_status),
        prevGmv: Number(a.prev_gmv || 0),
        newGmv: Number(a.new_gmv || 0),
        gapGmv: Number(a.gap_gmv || 0),
        prevCommission: Number(a.prev_commission || 0),
        newCommission: Number(a.new_commission || 0),
        detectedAt: Number(a.detected_at),
      }));
    } catch (adjErr: unknown) {
      if (
        !(
          typeof adjErr === 'object' &&
          adjErr !== null &&
          (adjErr as { code?: string }).code === 'ER_NO_SUCH_TABLE'
        )
      ) {
        throw adjErr;
      }
    }

    const isAdmin = (r.user.role === 'admin' || r.user.role === 'owner');
    return ok({
      orders: isAdmin
        ? orders
        : orders.map(({ commission: _c, commissionSource: _cs, ...rest }) => rest),
      byStore: [...storeMap.values()]
        .sort((a, b) => b.gmv - a.gmv)
        .map((st) => (isAdmin ? st : { storeName: st.storeName, orders: st.orders, qty: st.qty, gmv: st.gmv })),
      byProduct: [...productMap.values()]
        .sort((a, b) => b.gmv - a.gmv)
        .map((pr) => (isAdmin ? pr : { productName: pr.productName, storeName: pr.storeName, orders: pr.orders, qty: pr.qty, gmv: pr.gmv })),
      tmsByProduct: [...tmsMap.values()].sort((a, b) => b.tmsRawGmv - a.tmsRawGmv),
      adjustments: isAdmin
        ? adjustments
        : adjustments.map(({ prevCommission: _pc, newCommission: _nc, ...rest }) => rest),
    });
  } catch (err: unknown) {
    // Jika tabel tiktok_orders belum dibuat (belum pernah import Excel), kembalikan data kosong
    if (typeof err === 'object' && err !== null && (err as { code?: string }).code === 'ER_NO_SUCH_TABLE') {
      return ok({ orders: [], byStore: [], byProduct: [], tmsByProduct: [], adjustments: [] });
    }
    return fail('Gagal memuat data pesanan.', 500);
  }
}
