import ExcelJS from 'exceljs';
import {resolveReimport,type HistoricalOrder} from './order-mapping';
import { financeKey,financeStatus,type FinanceOrder } from './finance-import';
import JSZip from 'jszip';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { RowDataPacket } from 'mysql2/promise';
import { execute, query } from '@/lib/db';

const WIB_OFFSET_MS = 7 * 3600 * 1000;

export interface ParsedTiktokOrder {
  orderId: string;
  storeName: string;
  productName: string;
  contentType: string;
  paymentStatus: string;
  orderAt: number;
  orderDate: string;
  orderMin: number;
  slotStart: number;
  rawGmv: number;
  gmv: number;
  commission: number;
  commissionSource: 'actual' | 'estimated' | 'none';
  qty: number;
  returnedQty: number;
  isValid: boolean;
}

export interface SessionCandidate {
  id: string;
  hostId: string;
  hostName: string;
  studioId: string;
  studioName: string;
  date: string;
  slotStart: number;
  slotEnd: number;
  startedAt: number;
  endedAt: number | null;
  status: 'berjalan' | 'menunggu_hasil' | 'selesai';
  verified: boolean;
  viewers: number | null;
  gmv: number | null;
  commission: number | null;
  closings: number | null;
}

export interface SessionImportPreview {
  startedAt: number;
  endedAt: number | null;
  sessionId: string;
  hostId: string;
  hostName: string;
  date: string;
  slotStart: number;
  slotEnd: number;
  status: string;
  verified: boolean;
  validOrders: number;
  invalidOrders: number;
  gmv: number;
  commission: number;
  closings: number;
  skippedVerified: boolean;
}

export interface UnmatchedBucket {
  date: string;
  slotStart: number;
  validOrders: number;
  invalidOrders: number;
  gmv: number;
  commission: number;
}

export interface ImportParseResult {
  stats: {
    totalRows: number;
    financeRows: number;
    videoRows: number;
    otherRows: number;
    liveRows: number;
    nonLiveRows: number;
    validLiveRows: number;
    invalidLiveRows: number;
    matchedOrders: number;
    unmatchedOrders: number;
    preservedHistory: number;
  };
  historyExamples:{orderId:string;orderDate:string;previousHost:string;previousSessionId:string;suggestedHost:string|null;suggestedSessionId:string|null}[];
  financeOrders: FinanceOrder[];
  activeRunningInStudio: number;
  sessions: SessionImportPreview[];
  unmatchedBuckets: UnmatchedBucket[];
  orders: Array<ParsedTiktokOrder & { sessionId: string | null }>;
}

let ensuredTables = false;

/**
 * Pastikan tabel tiktok_orders & order_adjustments tersedia beserta kolom terbarunya.
 */
export async function ensureTiktokOrdersTable(): Promise<void> {
  if (ensuredTables) return;
  await execute(`
    CREATE TABLE IF NOT EXISTS tiktok_orders (
      order_id VARCHAR(64) NOT NULL PRIMARY KEY,
      studio_id VARCHAR(64) NOT NULL,
      session_id VARCHAR(64) NULL,
      order_at BIGINT NOT NULL,
      order_date CHAR(10) NOT NULL,
      slot_start SMALLINT NOT NULL,
      store_name VARCHAR(120) NOT NULL DEFAULT '',
      product_name VARCHAR(255) NOT NULL,
      payment_status VARCHAR(64) NOT NULL,
      raw_gmv BIGINT NOT NULL DEFAULT 0,
      gmv BIGINT NOT NULL DEFAULT 0,
      commission BIGINT NOT NULL DEFAULT 0,
      commission_source ENUM('actual','estimated','none') NOT NULL DEFAULT 'none',
      qty INT NOT NULL DEFAULT 1,
      returned_qty INT NOT NULL DEFAULT 0,
      imported_at BIGINT NOT NULL,
      KEY idx_tiktok_studio_date (studio_id, order_date),
      KEY idx_tiktok_session (session_id),
      CONSTRAINT fk_tiktok_studio FOREIGN KEY (studio_id) REFERENCES studios(id) ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);
  // Pastikan kolom store_name & raw_gmv ada bila tabel sudah terbuat sebelumnya
  const cols = await query<RowDataPacket>(
    "SHOW COLUMNS FROM tiktok_orders LIKE 'store_name'",
  );
  if (cols.length === 0) {
    await execute(
      "ALTER TABLE tiktok_orders ADD COLUMN store_name VARCHAR(120) NOT NULL DEFAULT '' AFTER slot_start",
    );
  }
  const rawGmvCols = await query<RowDataPacket>(
    "SHOW COLUMNS FROM tiktok_orders LIKE 'raw_gmv'",
  );
  if (rawGmvCols.length === 0) {
    await execute(
      'ALTER TABLE tiktok_orders ADD COLUMN raw_gmv BIGINT NOT NULL DEFAULT 0 AFTER payment_status',
    );
  }
  await execute(`
    CREATE TABLE IF NOT EXISTS order_adjustments (
      order_id VARCHAR(64) NOT NULL PRIMARY KEY,
      studio_id VARCHAR(64) NOT NULL,
      session_id VARCHAR(64) NULL,
      host_id VARCHAR(64) NULL,
      order_date CHAR(10) NOT NULL,
      order_month CHAR(7) NOT NULL,
      detected_month CHAR(7) NOT NULL,
      store_name VARCHAR(120) NOT NULL DEFAULT '',
      product_name VARCHAR(255) NOT NULL,
      prev_status VARCHAR(64) NOT NULL,
      new_status VARCHAR(64) NOT NULL,
      prev_gmv BIGINT NOT NULL DEFAULT 0,
      new_gmv BIGINT NOT NULL DEFAULT 0,
      gap_gmv BIGINT NOT NULL DEFAULT 0,
      prev_commission BIGINT NOT NULL DEFAULT 0,
      new_commission BIGINT NOT NULL DEFAULT 0,
      detected_at BIGINT NOT NULL,
      KEY idx_adj_host_order_month (host_id, order_month),
      KEY idx_adj_host_detected_month (host_id, detected_month)
    ) ENGINE=InnoDB
  `);
  ensuredTables = true;
}

function parseIndoInt(val: unknown): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val) : 0;
  let s = String(val).trim();
  if (!s || s === '/' || s === '-') return 0;
  // Tangani koma desimal Indonesia di akhir (mis. "1.638.907,00")
  s = s.replace(/,\d{1,2}$/, '');
  const cleaned = s.replace(/\./g, '').replace(/,/g, '').replace(/\s+/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

function buildWibTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
) {
  if (
    month < 1 || month > 12 ||
    day < 1 || day > 31 ||
    hour < 0 || hour > 23 ||
    minute < 0 || minute > 59 ||
    second < 0 || second > 59
  ) {
    return null;
  }
  const wibEpoch = Date.UTC(year, month - 1, day, hour, minute, second);
  const check=new Date(wibEpoch);
  if(check.getUTCFullYear()!==year||check.getUTCMonth()+1!==month||check.getUTCDate()!==day)return null;
  const orderAt = wibEpoch - WIB_OFFSET_MS;
  const orderDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const orderMin = hour * 60 + minute;
  const slotStart = hour * 60;
  return { orderAt, orderDate, orderMin, slotStart };
}

/** Konversi serial tanggal Excel (mis. 45200.5) ke bagian tanggal/jam apa adanya. */
function excelSerialToParts(serial: number): { y: number; m: number; d: number; H: number; M: number; S: number } {
  const ms = Math.round((serial - 25569) * 86400000); // 25569 = 1970-01-01 di kalender Excel
  const dt = new Date(ms);
  return {
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
    H: dt.getUTCHours(),
    M: dt.getUTCMinutes(),
    S: dt.getUTCSeconds(),
  };
}

function parseJakartaDateTime(val: unknown): {
  orderAt: number;
  orderDate: string;
  orderMin: number;
  slotStart: number;
} | null {
  if (val === null || val === undefined || val === '') return null;

  // 1. Serial tanggal Excel (terjadi saat tanggal diedit manual di Excel)
  if (typeof val === 'number' && Number.isFinite(val)) {
    const p = excelSerialToParts(val);
    if (p.y && p.m && p.d) {
      return buildWibTime(p.y, p.m, p.d, p.H, p.M, p.S);
    }
    return null;
  }

  // 2. Date object (exceljs mengembalikan Date berbasis UTC untuk sel tanggal)
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return buildWibTime(
      val.getUTCFullYear(),
      val.getUTCMonth() + 1,
      val.getUTCDate(),
      val.getUTCHours(),
      val.getUTCMinutes(),
      val.getUTCSeconds(),
    );
  }

  const s = String(val).trim();

  // 3. Format DD/MM/YYYY HH:mm(:ss) atau D/M/YYYY H:mm(:ss) atau pakai tanda '-'
  const m1 = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(s);
  if (m1) {
    return buildWibTime(
      Number(m1[3]),
      Number(m1[2]),
      Number(m1[1]),
      Number(m1[4] || '0'),
      Number(m1[5] || '0'),
      Number(m1[6] || '0'),
    );
  }

  // 4. Format YYYY-MM-DD HH:mm(:ss)
  const m2 = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/.exec(s);
  if (m2) {
    return buildWibTime(
      Number(m2[1]),
      Number(m2[2]),
      Number(m2[3]),
      Number(m2[4] || '0'),
      Number(m2[5] || '0'),
      Number(m2[6] || '0'),
    );
  }

  return null;
}

/** Ambil nilai sel yang "bersih" dari berbagai bentuk exceljs (formula, rich text, hyperlink). */
function normalizeCellValue(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    const anyV = v as unknown as Record<string, unknown>;
    if (Array.isArray(anyV.richText)) {
      return (anyV.richText as Array<{ text?: string }>).map((t) => t.text ?? '').join('');
    }
    if ('result' in anyV) return normalizeCellValue(anyV.result as ExcelJS.CellValue);
    if (typeof anyV.text === 'string') return anyV.text;
    if ('error' in anyV) return '';
    return '';
  }
  return v;
}

/**
 * Normalisasi file ekspor TikTok yang memakai prefix namespace non-standar
 * `relationships:id` (bukan `r:id`) pada atribut relasi sheet di workbook.xml.
 * ExcelJS hanya mengenali `r:id` secara harfiah sehingga sheet tidak terbaca.
 * Bila bukan pola tersebut, buffer dikembalikan apa adanya agar error asli tetap muncul.
 */
async function normalizeTiktokWorkbook(buffer: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length > 512) throw new Error('File Excel memiliki terlalu banyak entri.');

  const maxExpandedBytes = 64 * 1024 * 1024;
  let expandedBytes = 0;
  for (const entry of entries) {
    await pipeline(entry.nodeStream(), new Writable({
      write(chunk: Buffer, _encoding, done) {
        expandedBytes += chunk.length;
        done(expandedBytes > maxExpandedBytes ? new Error('Isi file Excel melebihi 64 MB setelah dibuka.') : undefined);
      },
    }));
  }

  const entry = zip.file('xl/workbook.xml');
  if (!entry) return buffer;
  const xml = await entry.async('string');
  if (!xml.includes('relationships:id=')) return buffer;
  zip.file('xl/workbook.xml', xml.replace(/relationships:id=/g, 'r:id='));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export async function parseTiktokExcelBuffer(buffer: Buffer, financeOnly = false): Promise<{
  totalRows: number;
  nonLiveRows: number;
  liveOrders: ParsedTiktokOrder[];
  financeOrders: FinanceOrder[];
}> {
  const wb = new ExcelJS.Workbook();
  const normalized = await normalizeTiktokWorkbook(buffer);
  try {
    await wb.xlsx.load(normalized as unknown as Parameters<typeof wb.xlsx.load>[0]);
  } catch {
    throw new Error('File Excel tidak bisa dibaca. Gunakan file .xlsx asli dari TikTok.');
  }
  const sheet = wb.worksheets[0];
  if (!sheet) {
    throw new Error('File Excel kosong atau tidak memiliki sheet.');
  }

  const dataRowCount = Math.max(0, sheet.actualRowCount - 1);
  if (dataRowCount === 0) {
    throw new Error('File Excel tidak memiliki baris transaksi.');
  }
  if (dataRowCount > 20000) {
    throw new Error('File terlalu besar: maksimal 20.000 baris per import.');
  }

  const headerRow = sheet.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, col) => {
    headers[col] = String(normalizeCellValue(cell.value)).trim();
  });

  const rows: Record<string, unknown>[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const obj: Record<string, unknown> = {};
    for (let c = 1; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      obj[key] = normalizeCellValue(row.getCell(c).value);
    }
    rows.push(obj);
  });
  if (rows.length === 0) {
    throw new Error('File Excel tidak memiliki baris transaksi.');
  }

  const sample = rows[0];
  const requiredCols = [
    'ID pesanan',
    'Jenis Konten',
    'Status penyelesaian pembayaran pesanan',
    'GMV',
    'Tanggal pesanan',
    'ID SKU', 'Mata uang', 'Total penghasilan akhir', 'Tanggal penyelesaian pembayaran komisi',
  ];
  for (const col of requiredCols) {
    if (!(col in sample)) {
      throw new Error(`Kolom wajib "${col}" tidak ditemukan di file Excel.`);
    }
  }

  let nonLiveRows = 0;
  const liveOrders: ParsedTiktokOrder[] = [];
  const financeOrders: FinanceOrder[] = [];
  const keys=new Set<string>();
  const liveIds=new Set<string>();

  for (const row of rows) {
    const contentType = String(row['Jenis Konten'] ?? '').trim();
    if (contentType.toUpperCase() !== 'LIVE') nonLiveRows++;

    const orderId = String(row['ID pesanan'] ?? '').trim();
    const dt = parseJakartaDateTime(row['Tanggal pesanan']);
    if (!orderId || !dt) throw new Error("ID pesanan atau tanggal order tidak valid.");
    const skuId=String(row["ID SKU"]??"").trim();
    if(!skuId||orderId.length>64||skuId.length>64)throw new Error("ID pesanan/SKU tidak valid.");
    if(String(row["Mata uang"]??"").trim().toUpperCase()!=="IDR")throw new Error("Keuangan saat ini hanya mendukung mata uang IDR.");
    const key=financeKey(orderId,skuId);
    if(keys.has(key))throw new Error("ID pesanan + SKU duplikat dalam file. Periksa sumber Excel.");
    keys.add(key);

    const paymentStatus = String(row['Status penyelesaian pembayaran pesanan'] ?? '').trim();
    const isInvalid = paymentStatus.toLowerCase() === 'tidak memenuhi syarat';

    const rawGmv = parseIndoInt(row['GMV']);
    const estComm =
      parseIndoInt(row['Perkiraan komisi standar']) +
      parseIndoInt(row['Perkiraan komisi Iklan Toko']) +
      parseIndoInt(row['Perkiraan Bonus']) +
      parseIndoInt(row['Perkiraan Bonus mitra afiliasi']);
    const actualComm = parseIndoInt(row['Total penghasilan akhir']);

    const actualValue=row['Total penghasilan akhir'];
    const actualText=String(actualValue??'').trim();
    const actualValid=typeof actualValue==='number'?Number.isFinite(actualValue):/^-?\d[\d.,\s]*$/.test(actualText);
    const actual=actualValid?(actualText.startsWith('-')?-parseIndoInt(actualText.slice(1)):parseIndoInt(actualValue)):null;
    const settlement=parseJakartaDateTime(row['Tanggal penyelesaian pembayaran komisi']);
    const settled=settlement?.orderDate||null;
    const type=contentType.toLowerCase();
    const source=type==='live'?'live':type==='video'?'video':type==='showcase'?'showcase':'other';
    const quantity=(value:unknown)=>{const text=String(value??'').trim();if(!text||!/^\d+$/.test(text))return null;const n=Number(text);return Number.isInteger(n)&&n>=0&&n<=2147483647?n:null};
    financeOrders.push({key,orderId,skuId,contentId:String(row['ID Konten']??'').trim().slice(0,100),source,affiliate:String(row['Mitra afiliasi']??'').trim().slice(0,160),store:String(row['Nama toko']??'').trim().slice(0,120),product:String(row['Nama produk']??'').trim().slice(0,255),paymentStatus,status:financeStatus(paymentStatus,actual,settled),orderDate:dt.orderDate,orderAt:dt.orderAt,settledDate:settled,settledAt:settlement?.orderAt??null,estimate:estComm,actual,rawGmv,qty:quantity(row['Produk terjual']),returnedQty:quantity(row['Produk yang dikembalikan dananya'])});
    if(source!=='live')continue;
    if(!financeOnly&&liveIds.has(orderId))throw new Error('Beberapa SKU LIVE pada satu ID pesanan belum didukung modul sesi. Import dihentikan agar hasil tidak salah.');
    liveIds.add(orderId);
    let gmv = 0;
    let commission = 0;
    let commissionSource: 'actual' | 'estimated' | 'none' = 'none';

    if (!isInvalid) {
      gmv = rawGmv;
      if (paymentStatus.toLowerCase() === 'sudah dibayar' && actualComm > 0) {
        commission = actualComm;
        commissionSource = 'actual';
      } else {
        commission = estComm;
        commissionSource = 'estimated';
      }
    }

    liveOrders.push({
      orderId,
      storeName: String(row['Nama toko'] ?? '').trim().slice(0, 120),
      productName: String(row['Nama produk'] ?? '').trim().slice(0, 255),
      contentType,
      paymentStatus,
      orderAt: dt.orderAt,
      orderDate: dt.orderDate,
      orderMin: dt.orderMin,
      slotStart: dt.slotStart,
      rawGmv,
      gmv,
      commission,
      commissionSource,
      qty: Math.max(1, parseIndoInt(row['Produk terjual']) || 1),
      returnedQty: parseIndoInt(row['Produk yang dikembalikan dananya']),
      isValid: !isInvalid,
    });
  }

  return {
    totalRows: rows.length,
    nonLiveRows,
    liveOrders,financeOrders,
  };
}

/**
 * Mencocokkan order TikTok LIVE ke sesi Hostlive di studio tertentu
 * 100% berdasarkan waktu pesanan (TANPA ID Konten).
 */
export async function analyzeImportForStudio(
  studioId: string,
  buffer: Buffer,
  allowOverwriteVerified = false,
): Promise<ImportParseResult> {
  const parsed = await parseTiktokExcelBuffer(buffer, studioId === 'finance-only');
  return analyzeParsedImportForStudio(studioId, parsed, allowOverwriteVerified);
}

export async function analyzeParsedImportForStudio(
  studioId: string,
  parsed: Awaited<ReturnType<typeof parseTiktokExcelBuffer>>,
  allowOverwriteVerified = false,
): Promise<ImportParseResult> {
  if(studioId==="finance-only")return {stats:{totalRows:parsed.totalRows,financeRows:parsed.financeOrders.length,videoRows:parsed.financeOrders.filter(o=>o.source==="video").length,otherRows:parsed.financeOrders.filter(o=>o.source!=="video"&&o.source!=="live").length,liveRows:parsed.liveOrders.length,nonLiveRows:parsed.nonLiveRows,validLiveRows:parsed.liveOrders.filter(o=>o.isValid).length,invalidLiveRows:parsed.liveOrders.filter(o=>!o.isValid).length,matchedOrders:0,unmatchedOrders:0,preservedHistory:0},historyExamples:[],financeOrders:parsed.financeOrders,activeRunningInStudio:0,sessions:[],unmatchedBuckets:[],orders:[]};
  const dates = [...new Set(parsed.liveOrders.map((o) => o.orderDate))];
  const times=parsed.liveOrders.map(o=>o.orderAt);
  const previous=new Map<string,HistoricalOrder>();
  for(let i=0;i<parsed.liveOrders.length;i+=500){const ids=parsed.liveOrders.slice(i,i+500).map(o=>o.orderId);const rows=await query<RowDataPacket>('SELECT order_id,studio_id,session_id,order_date,order_at FROM tiktok_orders WHERE order_id IN ('+ids.map(()=>'?').join(',')+')',ids);for(const r of rows)previous.set(String(r.order_id),{studioId:String(r.studio_id),sessionId:r.session_id?String(r.session_id):null,orderDate:String(r.order_date),orderAt:Number(r.order_at)});}
  const historicalIds=[...new Set([...previous.values()].filter(r=>r.studioId===studioId&&r.sessionId).map(r=>r.sessionId!))];

  const runningRows = await query<RowDataPacket>(
    "SELECT COUNT(*) AS cnt FROM sessions WHERE studio_id = ? AND status = 'berjalan'",
    [studioId],
  );
  const activeRunningInStudio = Number(runningRows[0]?.cnt || 0);

  let candidates: SessionCandidate[] = [];
  if (dates.length > 0) {
    const placeholders = dates.map(() => '?').join(',');
    const rows = await query<RowDataPacket>(
      `SELECT id, host_id, host_name, studio_id, studio_name, date, slot_start, slot_end,
              started_at, ended_at, status, verified, viewers, gmv, commission, closings
       FROM sessions
       WHERE studio_id = ? AND cover_of IS NULL AND (date IN (${placeholders}) OR (started_at <= ? AND (ended_at > ? OR status='berjalan')) ${historicalIds.length?'OR id IN ('+historicalIds.map(()=>'?').join(',')+')':''})
       ORDER BY date ASC, slot_start ASC`,
      [studioId, ...dates,Math.max(...times),Math.min(...times),...historicalIds],
    );
    candidates = rows.map((r) => ({
      id: String(r.id),
      hostId: String(r.host_id),
      hostName: String(r.host_name),
      studioId: String(r.studio_id),
      studioName: String(r.studio_name),
      date: String(r.date),
      slotStart: Number(r.slot_start),
      slotEnd: Number(r.slot_end),
      startedAt: Number(r.started_at),
      endedAt: r.ended_at !== null ? Number(r.ended_at) : null,
      status: r.status as SessionCandidate['status'],
      verified: Boolean(r.verified),
      viewers: r.viewers !== null ? Number(r.viewers) : null,
      gmv: r.gmv !== null ? Number(r.gmv) : null,
      commission: r.commission !== null ? Number(r.commission) : null,
      closings: r.closings !== null ? Number(r.closings) : null,
    }));
  }

  const bySession = new Map<string, SessionImportPreview>();
  const unmatchedMap = new Map<string, UnmatchedBucket>();
  const matchedOrdersList: Array<ParsedTiktokOrder & { sessionId: string | null }> = [];

  let validLiveRows = 0;
  let invalidLiveRows = 0;
  let matchedCount = 0;
  let unmatchedCount = 0,preservedHistory=0;
  const historyExamples:ImportParseResult['historyExamples']=[];

  for (const order of parsed.liveOrders) {
    if (order.isValid) validLiveRows++;
    else invalidLiveRows++;

    // 1. Cocokkan berdasar rentang waktu nyata sesi (started_at <= orderAt <= ended_at)
    const {session:matched,preserved,suggested}=resolveReimport(order,studioId,candidates,previous.get(order.orderId));
    if(preserved&&matched){preservedHistory++;if(historyExamples.length<30)historyExamples.push({orderId:order.orderId,orderDate:order.orderDate,previousHost:matched.hostName,previousSessionId:matched.id,suggestedHost:suggested?.hostName??null,suggestedSessionId:suggested?.id??null});}

    if (matched) {
      matchedCount++;
      matchedOrdersList.push({ ...order, sessionId: matched.id });

      const existing = bySession.get(matched.id) || {
        sessionId: matched.id,
        hostId: matched.hostId,
        hostName: matched.hostName,
        date: matched.date,
        slotStart: matched.slotStart,
        slotEnd: matched.slotEnd,
        startedAt: matched.startedAt,
        endedAt: matched.endedAt,
        status: matched.status,
        verified: matched.verified,
        validOrders: 0,
        invalidOrders: 0,
        gmv: 0,
        commission: 0,
        closings: 0,
        skippedVerified: matched.verified && !allowOverwriteVerified,
      };

      if (order.isValid) {
        existing.validOrders += 1;
        existing.closings += 1;
        existing.gmv += order.gmv;
        existing.commission += order.commission;
      } else {
        existing.invalidOrders += 1;
      }
      bySession.set(matched.id, existing);
    } else {
      unmatchedCount++;
      matchedOrdersList.push({ ...order, sessionId: null });

      const key = `${order.orderDate}|${order.slotStart}`;
      const bucket = unmatchedMap.get(key) || {
        date: order.orderDate,
        slotStart: order.slotStart,
        validOrders: 0,
        invalidOrders: 0,
        gmv: 0,
        commission: 0,
      };
      if (order.isValid) {
        bucket.validOrders += 1;
        bucket.gmv += order.gmv;
        bucket.commission += order.commission;
      } else {
        bucket.invalidOrders += 1;
      }
      unmatchedMap.set(key, bucket);
    }
  }

  return {
    stats: {
      totalRows: parsed.totalRows,
      financeRows:parsed.financeOrders.length,
      videoRows:parsed.financeOrders.filter(o=>o.source==="video").length,
      otherRows:parsed.financeOrders.filter(o=>o.source!=="video"&&o.source!=="live").length,
      liveRows: parsed.liveOrders.length,
      nonLiveRows: parsed.nonLiveRows,
      validLiveRows,
      invalidLiveRows,
      matchedOrders: matchedCount,
      unmatchedOrders: unmatchedCount,
      preservedHistory,
    },
    historyExamples,
    financeOrders:parsed.financeOrders,
    activeRunningInStudio,
    sessions: [...bySession.values()].sort((a, b) =>
      a.date === b.date ? a.slotStart - b.slotStart : b.date.localeCompare(a.date),
    ),
    unmatchedBuckets: [...unmatchedMap.values()].sort((a, b) =>
      a.date === b.date ? a.slotStart - b.slotStart : b.date.localeCompare(a.date),
    ),
    orders: matchedOrdersList,
  };
}
