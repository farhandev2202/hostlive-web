import { ImportUploadError, readImportUpload } from '@/lib/import-upload';
import type { RowDataPacket } from 'mysql2/promise';
import { requireAdmin, ok, fail } from '@/lib/http';
import { getPool } from '@/lib/db';
import { upsertFinanceOrders } from '@/lib/finance-import';
import { loadStudio } from '@/lib/queries';
import { jakartaMonth } from '@/lib/time';
import { isValidId } from '@/lib/validate';
import { backupBeforeImport } from '@/lib/backup-engine';
import { withLiveMutation } from '@/lib/live-mutation';
import { finalReportMonths } from '@/lib/report-lock';
import { writeAudit } from '@/lib/audit';
import { queueImportDates } from '@/lib/telegram-db';
import { analyzeParsedImportForStudio, parseTiktokExcelBuffer } from '@/lib/tiktok-import';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;

  try {
    const { studioId, allowOverwriteVerified, file } = await readImportUpload(req);

    const financeOnly=studioId==="finance-only";
    if (!financeOnly&&!isValidId(studioId)) return fail('Studio tidak valid.', 400);
    const studio = financeOnly?{id:studioId,name:"Keuangan saja"}:await loadStudio(studioId);
    if (!studio) return fail('Studio tidak ditemukan.', 404);

    const buffer = Buffer.from(await file.arrayBuffer());
    const parsed = await parseTiktokExcelBuffer(buffer, financeOnly);
    return await withLiveMutation(async () => {
    const analysis = await analyzeParsedImportForStudio(studioId, parsed, allowOverwriteVerified);
    if(analysis.sessions.some(s=>s.skippedVerified))return fail("Import menyentuh sesi terverifikasi. Periksa preview dan izinkan koreksi secara eksplisit.",409);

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
      if (!financeOnly) {
        const [studios] = await conn.execute<RowDataPacket[]>('SELECT id FROM studios WHERE id = ? FOR UPDATE', [studioId]);
        if (!studios.length) {
          await conn.rollback();
          return fail('Studio tidak ditemukan.', 404);
        }
        const months = [
          ...analysis.orders.map((order) => order.orderDate.slice(0, 7)),
          ...analysis.sessions.map((session) => session.date.slice(0, 7)),
        ];
        const locked = await finalReportMonths(months, conn);
        if (locked.length) {
          await conn.rollback();
          return fail(`Impor operasional diblokir. Laporan bulan ${locked.join(', ')} telah final.`, 409);
        }
      }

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

      }

      for (let i = 0; i < analysis.orders.length; i += 250) {
        const batch = analysis.orders.slice(i, i + 250);
        const placeholders = batch.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
        await conn.execute(
          `INSERT INTO tiktok_orders
            (order_id, studio_id, session_id, order_at, order_date, slot_start, store_name, product_name,
             payment_status, raw_gmv, gmv, commission, commission_source, qty, returned_qty, imported_at)
           VALUES ${placeholders}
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
          batch.flatMap((order) => [
            order.orderId, studioId, order.sessionId, order.orderAt, order.orderDate, order.slotStart,
            order.storeName, order.productName, order.paymentStatus, order.rawGmv, order.gmv,
            order.commission, order.commissionSource, order.qty, order.returnedQty, now,
          ]),
        );
      }

      // Credit only newly attributed orders. Existing linked orders keep their history.
      const attributed = analysis.orders.filter(order => order.sessionId && !existingMap.get(order.orderId)?.sessionId);
      for (let i = 0; i < attributed.length; i += 250) {
        const ids = attributed.slice(i, i + 250).map(order => order.orderId);
        await conn.execute(
          `UPDATE tiktok_orders t JOIN sessions s ON s.id = t.session_id
           SET t.actual_session_id = COALESCE((
             SELECT CASE WHEN COUNT(*) = 1 THEN MIN(b.id) END
             FROM sessions b WHERE b.cover_of = s.id AND b.studio_id = s.studio_id
               AND b.status = 'selesai' AND b.started_at <= t.order_at AND t.order_at < b.ended_at
           ), s.id)
           WHERE t.order_id IN (${ids.map(() => '?').join(',')}) AND t.actual_session_id IS NULL
             AND s.started_at <= t.order_at AND t.order_at < s.ended_at`,
          ids,
        );
        await conn.execute(
          `UPDATE tiktok_orders t JOIN sessions p ON p.id=t.actual_session_id AND p.studio_id=t.studio_id
           SET t.actual_host_id=p.host_id WHERE t.order_id IN (${ids.map(() => '?').join(',')})`,
          ids,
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
      }, conn);
      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }



    return ok({
      updatedSessions,
      skippedVerifiedCount,
      skippedLiveCount,
      recordedAdjustments,
      stats: analysis.stats,
    });
    });
  } catch (err) {
    if (err instanceof ImportUploadError) return fail(err.message, err.status);
    if (typeof err === 'object' && err !== null && 'code' in err) {
      console.error('TikTok import failed:', err.code);
      return fail('Layanan impor tidak dapat memproses file saat ini.', 500);
    }
    const msg = err instanceof Error ? err.message : 'Gagal memproses import Excel.';
    return fail(msg, 400);
  }
}
