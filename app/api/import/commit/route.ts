import type { RowDataPacket } from 'mysql2/promise';
import { requireAdmin, ok, fail } from '@/lib/http';
import { getPool } from '@/lib/db';
import { ensureFinanceTables,upsertFinanceOrders } from '@/lib/finance-import';
import { loadStudio } from '@/lib/queries';
import { jakartaMonth } from '@/lib/time';
import { isValidId } from '@/lib/validate';
import { backupBeforeImport } from '@/lib/backup-engine';
import {withLiveMutation} from '@/lib/live-mutation';
import { writeAudit } from '@/lib/audit';
import { queueImportDates } from '@/lib/telegram-db';
import { analyzeImportForStudio, ensureTiktokOrdersTable } from '@/lib/tiktok-import';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Batas upload: 5 MB — cukup untuk file ekspor TikTok bulanan. */
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;

  try {
    const form = await req.formData();
    const studioId = String(form.get('studioId') ?? '').trim();
    const allowOverwriteVerified = form.get('allowOverwriteVerified') === 'true';
    const file = form.get('file');

    const financeOnly=studioId==="finance-only";
    if (!financeOnly&&!isValidId(studioId)) return fail('Studio tidak valid.', 400);
    const studio = financeOnly?{id:studioId,name:"Keuangan saja"}:await loadStudio(studioId);
    if (!studio) return fail('Studio tidak ditemukan.', 404);

    if (!(file instanceof File)) return fail('File Excel (.xlsx) wajib diunggah.', 400);
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      return fail('Format file harus .xlsx.', 400);
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return fail('Ukuran file maksimal 5 MB.', 413);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    return await withLiveMutation(async()=>{
    const analysis = await analyzeImportForStudio(studioId, buffer, allowOverwriteVerified);
    if(analysis.sessions.some(s=>s.skippedVerified))return fail("Import menyentuh sesi terverifikasi. Periksa preview dan izinkan koreksi secara eksplisit.",409);

    await ensureTiktokOrdersTable();
    await ensureFinanceTables();
    await backupBeforeImport();

    const now = Date.now();
    const currentMonth = jakartaMonth();
    const conn = await getPool().getConnection();
    let updatedSessions = 0;
    let skippedVerifiedCount = 0;
    let skippedLiveCount = 0;
    let recordedAdjustments = 0;

    try {
      await conn.beginTransaction();
      if(!financeOnly){const [st]=await conn.query<RowDataPacket[]>("SELECT id FROM studios WHERE id=? FOR UPDATE",[studioId]);if(!st.length)throw Error("Studio tidak ditemukan.");
      const months=[...new Set([...analysis.orders.map(o=>o.orderDate.slice(0,7)),...analysis.sessions.map(s=>s.date.slice(0,7))])];
      if(months.length){const [locked]=await conn.query<RowDataPacket[]>("SELECT month FROM month_report_status WHERE status='final' AND month IN ("+months.map(()=>"?").join(",")+") FOR UPDATE",months);if(locked.length)throw Error("Import operasional diblokir: laporan bulan "+locked.map(x=>x.month).join(", ")+" telah final.");}}

      // Preload existing orders untuk mendeteksi perubahan status/gap lintas bulan
      const orderIds = analysis.orders.map((o) => o.orderId);
      const existingMap = new Map<
        string,
        {
          studioId: string;
          sessionId: string | null;
          orderDate: string;
          orderAt:number;
          paymentStatus: string;
          gmv: number;
          commission: number;
        }
      >();
      if (orderIds.length > 0) {
        const chunkSize = 500;
        for (let i = 0; i < orderIds.length; i += chunkSize) {
          const slice = orderIds.slice(i, i + chunkSize);
          const ph = slice.map(() => '?').join(',');
          const [exRows] = await conn.query<RowDataPacket[]>(
            `SELECT order_id, studio_id, session_id, order_date, order_at, payment_status, gmv, commission
             FROM tiktok_orders
             WHERE order_id IN (${ph}) FOR UPDATE`,
            slice,
          );
          for (const row of exRows) {
            existingMap.set(String(row.order_id), {
              studioId: String(row.studio_id),
              sessionId: row.session_id ? String(row.session_id) : null,
              orderDate: String(row.order_date),
              orderAt:Number(row.order_at),
              paymentStatus: String(row.payment_status),
              gmv: Number(row.gmv || 0),
              commission: Number(row.commission || 0),
            });
          }
        }
      }

      for(const o of analysis.orders){const prev=existingMap.get(o.orderId);if(prev&&(prev.orderDate!==o.orderDate||prev.orderAt!==o.orderAt))throw Error("Waktu order "+o.orderId+" berubah. Perlu review admin.");if(prev&&prev.studioId!==studioId)throw Error("Konflik studio untuk order "+o.orderId+". Import dihentikan; periksa sumber Excel.");if(prev?.sessionId&&prev.sessionId!==o.sessionId)throw Error("Mapping order "+o.orderId+" berbeda dari riwayat. Perlu review admin sebelum import ulang.");}
      await upsertFinanceOrders(conn,analysis.financeOrders,now);
      // Map session_id -> host_id untuk catatan adjustment per host
      const sessionHostMap = new Map<string, string>();
      for (const s of analysis.sessions) {
        sessionHostMap.set(s.sessionId, s.hostId);
      }

      // 1. Upsert semua order LIVE ke tiktok_orders + catat gap lintas bulan bila ada pembatalan/penurunan
      for (const o of analysis.orders) {
        const prev = existingMap.get(o.orderId);
        const effectiveSessionId = o.sessionId || prev?.sessionId || null;

        if (prev) {
          const orderMonth = prev.orderDate.slice(0, 7);
          const wasValid =
            prev.paymentStatus.toLowerCase() !== 'tidak memenuhi syarat' && prev.gmv > 0;
          const isNowReduced =
            o.paymentStatus.toLowerCase() === 'tidak memenuhi syarat' || o.gmv < prev.gmv;

          if (orderMonth < currentMonth && wasValid && isNowReduced) {
            let hostId: string | null = effectiveSessionId
              ? sessionHostMap.get(effectiveSessionId) || null
              : null;
            if (!hostId && effectiveSessionId) {
              const [hRows] = await conn.query<RowDataPacket[]>(
                'SELECT host_id FROM sessions WHERE id = ? LIMIT 1',
                [effectiveSessionId],
              );
              hostId = hRows[0]?.host_id ? String(hRows[0].host_id) : null;
              if (hostId) sessionHostMap.set(effectiveSessionId, hostId);
            }

            const gapGmv = Math.max(0, prev.gmv - o.gmv);
            await conn.execute(
              `INSERT INTO order_adjustments
                (order_id, studio_id, session_id, host_id, order_date, order_month, detected_month,
                 store_name, product_name, prev_status, new_status, prev_gmv, new_gmv, gap_gmv,
                 prev_commission, new_commission, detected_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 new_status = VALUES(new_status),
                 new_gmv = VALUES(new_gmv),
                 gap_gmv = GREATEST(prev_gmv - VALUES(new_gmv), 0),
                 new_commission = VALUES(new_commission),
                 detected_month = VALUES(detected_month),
                 detected_at = VALUES(detected_at)`,
              [
                o.orderId,
                studioId,
                effectiveSessionId,
                hostId,
                o.orderDate,
                orderMonth,
                currentMonth,
                o.storeName,
                o.productName,
                prev.paymentStatus,
                o.paymentStatus,
                prev.gmv,
                o.gmv,
                gapGmv,
                prev.commission,
                o.commission,
                now,
              ],
            );
            recordedAdjustments++;
          }
        }

        await conn.execute(
          `INSERT INTO tiktok_orders
            (order_id, studio_id, session_id, order_at, order_date, slot_start, store_name, product_name,
             payment_status, raw_gmv, gmv, commission, commission_source, qty, returned_qty, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             session_id = VALUES(session_id),
             order_at = VALUES(order_at),
             order_date = VALUES(order_date),
             slot_start = VALUES(slot_start),
             store_name = VALUES(store_name),
             product_name = VALUES(product_name),
             payment_status = VALUES(payment_status),
             raw_gmv = VALUES(raw_gmv),
             gmv = VALUES(gmv),
             commission = VALUES(commission),
             commission_source = VALUES(commission_source),
             qty = VALUES(qty),
             returned_qty = VALUES(returned_qty),
             imported_at = VALUES(imported_at)`,
          [
            o.orderId,
            studioId,
            o.sessionId,
            o.orderAt,
            o.orderDate,
            o.slotStart,
            o.storeName,
            o.productName,
            o.paymentStatus,
            o.rawGmv,
            o.gmv,
            o.commission,
            o.commissionSource,
            o.qty,
            o.returnedQty,
            now,
          ],
        );
      }

      // 2. Agregasi ulang dari tiktok_orders untuk tiap sesi yang cocok
      for (const s of analysis.sessions) {
        if (s.skippedVerified) {
          skippedVerifiedCount++;
          continue;
        }
        // Jangan sentuh sesi yang sedang live agar angka host tidak berubah.
        if (s.status === 'berjalan') {
          skippedLiveCount++;
          continue;
        }

        const [aggRows] = await conn.query<RowDataPacket[]>(
          `SELECT
             COALESCE(SUM(CASE WHEN LOWER(payment_status) <> 'tidak memenuhi syarat' THEN gmv ELSE 0 END), 0) AS total_gmv,
             COALESCE(SUM(CASE WHEN LOWER(payment_status) <> 'tidak memenuhi syarat' THEN commission ELSE 0 END), 0) AS total_commission,
             SUM(CASE WHEN LOWER(payment_status) <> 'tidak memenuhi syarat' THEN 1 ELSE 0 END) AS total_closings
           FROM tiktok_orders
           WHERE session_id = ?`,
          [s.sessionId],
        );

        const agg = aggRows[0];
        const totalGmv = Number(agg?.total_gmv || 0);
        const totalComm = Number(agg?.total_commission || 0);
        const totalClosings = Number(agg?.total_closings || 0);

        await conn.execute(
          `UPDATE sessions
           SET gmv = ?,
               commission = ?,
               closings = ?
           WHERE id = ? AND cover_of IS NULL`,
          [totalGmv, totalComm, totalClosings, s.sessionId],
        );
        updatedSessions++;
      }

      if(!financeOnly)await queueImportDates(conn,analysis.orders.map(o=>o.orderDate),now);
      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }

    await writeAudit({
      actor: r.user,
      action: 'session.excelImport',
      entityType: 'studio',
      entityId: studioId,
      summary: `Import Excel TikTok (${studio.name}): ${updatedSessions} sesi diperbarui, ${analysis.stats.matchedOrders} order cocok${skippedLiveCount ? `, ${skippedLiveCount} sesi live dilewati` : ''}${recordedAdjustments ? `, ${recordedAdjustments} gap lintas bulan` : ''}`,
      after: {
        fileName: file.name,
        stats: analysis.stats,
        historyExamples:analysis.historyExamples,
        updatedSessions,
        skippedVerifiedCount,
        skippedLiveCount,
        recordedAdjustments,
      },
    });

    return ok({
      updatedSessions,
      skippedVerifiedCount,
      skippedLiveCount,
      recordedAdjustments,
      stats: analysis.stats,
    });
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal memproses import Excel.';
    return fail(msg, 400);
  }
}
