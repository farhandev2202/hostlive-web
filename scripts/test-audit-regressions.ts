import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import ExcelJS from 'exceljs';
import mysql, { type RowDataPacket } from 'mysql2/promise';
import { getPool } from '../lib/db';
import { ensureMonthReportTable } from '../lib/month-report-db';
import { generateTotpSecret, hashRecoveryCode } from '../lib/totp';

const month = '2026-11';
const adminToken = randomBytes(32).toString('hex');
const hostToken = randomBytes(32).toString('hex');
const recoveryA = '12345-ABCDE';
const recoveryB = '98765-FEDCB';
const hash = (value: string) => createHash('sha256').update(value).digest('hex');

async function availablePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

async function main() {
  const host = process.env.DB_HOST || '127.0.0.1';
  assert(process.env.NODE_ENV !== 'production' && ['127.0.0.1', 'localhost', '::1'].includes(host));
  const database = 'hostlive_audit_test_' + randomBytes(8).toString('hex');
  const control = await mysql.createConnection({
    host, port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });
  const port = await availablePort();
  let server: ReturnType<typeof spawn> | undefined;
  let created = false;
  try {
    await control.query('CREATE DATABASE ' + database + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci');
    created = true;
    await control.query('USE ' + database);
    const schema = await readFile('db/schema.sql', 'utf8');
    await control.query(schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS hosts')));
    await control.query('ALTER TABLE month_report_status DROP COLUMN snapshot_json');

    const now = Date.now();
    await control.execute(
      `INSERT INTO hosts (id,username,password_hash,name,initials,role,totp_secret,totp_enabled_at,totp_recovery_json,created_at,updated_at)
       VALUES ('admin-test','admin-test','unused','Test Admin','TA','admin',?,?,?,?,?),
              ('host-test','host-test','unused','Test Host','TH','host',NULL,NULL,NULL,?,?)`,
      [generateTotpSecret(), now, JSON.stringify([hashRecoveryCode(recoveryA), hashRecoveryCode(recoveryB)]),
        now, now, now, now],
    );
    await control.execute(
      `INSERT INTO auth_sessions (token,host_id,expires_at,created_at,last_seen_at)
       VALUES (?,'admin-test',?,?,?),(?,'host-test',?,?,?)`,
      [hash(adminToken), now + 600_000, now, now, hash(hostToken), now + 600_000, now, now],
    );
    await control.query("INSERT INTO studios (id,name) VALUES ('studio-test','Test Studio')");
    await control.execute(
      `INSERT INTO sessions (id,host_id,owner_uid,host_name,host_initials,studio_id,studio_name,date,
       slot_start,slot_end,started_at,ended_at,status,viewers)
       VALUES ('session-test','host-test','host-test','Test Host','TH','studio-test','Test Studio',
       '2026-11-30',1380,1440,?,?,'selesai',25)`,
      [Date.parse('2026-11-30T23:00:00+07:00'), Date.parse('2026-12-01T00:30:00+07:00')],
    );

    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
      env: { ...process.env, DB_NAME: database, BACKUP_DIR: path.join(tmpdir(), database), NEXT_TELEMETRY_DISABLED: '1' },
      stdio: 'inherit',
      windowsHide: true,
    });
    const send = (endpoint: string, init: RequestInit = {}, token = adminToken) => {
      const headers = new Headers(init.headers);
      if (token) headers.set('cookie', 'hostlive_session=' + token);
      return fetch(`http://127.0.0.1:${port}${endpoint}`, { ...init, headers, signal: AbortSignal.timeout(10_000) });
    };
    const json = (endpoint: string, method: string, body: object, token = adminToken) =>
      send(endpoint, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, token);

    let health: Response | undefined;
    for (let i = 0; i < 30 && !health && server.exitCode === null; i++) {
      try {
        health = await send('/api/health', {}, '');
      } catch {
        await delay(250);
      }
    }
    assert.equal(health?.status, 503, 'An old schema cannot report healthy');
    process.env.DB_NAME = database;
    try {
      await ensureMonthReportTable();
    } finally {
      await getPool().end();
    }
    assert.equal((await send('/api/health', {}, '')).status, 200);
    await control.execute("INSERT INTO suppliers (id,name,address,created_at,updated_at) VALUES ('supplier-test','Supplier','',?,?)",[now,now]);
    await control.execute(
      `INSERT INTO supplier_samples (id,supplier_id,product,quantity,unit_price,ownership,received_date,created_at,updated_at)
       VALUES ('owned-test','supplier-test','Holder',2,500,'owned','2026-10-01',?,?),
              ('rented-test','supplier-test','Sewa',1,200,'rented','2026-10-01',?,?),
              ('unvalued-test','supplier-test','Tanpa harga',1,NULL,'owned','2026-10-01',?,?)`,
      [now,now,now,now,now,now],
    );
    const balance = async (date:string) => {
      const result = await send('/api/admin/assets?date='+date);
      assert.equal(result.status,200,await result.clone().text());
      return result.json();
    };
    const bank=await json('/api/admin/assets','POST',{action:'position.save',date:'2026-10-31',cashBank:2000,debt:0,otherAssets:0,note:'',expectedUpdatedAt:null});
    assert.equal(bank.status,200,await bank.clone().text());
    const october=await balance('2026-10-31'), november=await balance('2026-11-01');
    assert.equal(october.position.totalAssets,'3000');
    assert.equal(november.position.totalAssets,null);
    assert.equal(november.bank.cashBank,2000);
    assert.equal(november.samples.length,2);
    assert.equal(november.samples.find((sample:{id:string})=>sample.id==='unvalued-test').value,null);
    const equipment=await json('/api/admin/assets','POST',{action:'asset.create',sampleId:'owned-test',name:'Holder',category:'equipment',location:'',acquiredDate:'2026-10-01',quantity:2,cost:1000,residual:0,lifeMonths:0,disposedDate:null,note:''});
    assert.equal(equipment.status,200,await equipment.clone().text());
    const linked=await balance('2026-10-31');
    assert.equal(linked.sampleTotal,'0');
    assert.equal(linked.position.totalAssets,'3000');


    const manual = await json('/api/sessions/manual','POST',{
      hostId:'host-test',studioId:'studio-test',date:'2026-10-15',startTime:'23:45',endTime:'00:15',duration:60,viewers:0,
    });
    assert.equal(manual.status,200,await manual.clone().text());
    const manualSession=(await manual.json()).session;
    assert.equal(manualSession.endedAt,Date.parse('2026-10-16T00:15:00+07:00'));
    assert.equal(manualSession.slotEnd-manualSession.slotStart,60);
    const correctionPath='/api/admin/session-correction/'+manualSession.id;
    const correction={hostId:'host-test',studioId:'studio-test',duration:1440,startedAt:manualSession.startedAt,endedAt:manualSession.endedAt,reason:'Perbarui durasi sesi'};
    const correctionPreview=await json(correctionPath,'POST',{...correction,action:'preview'});
    assert.equal(correctionPreview.status,200,await correctionPreview.clone().text());
    const correctionApply=await json(correctionPath,'POST',{...correction,action:'apply',key:(await correctionPreview.json()).key});
    assert.equal(correctionApply.status,200,await correctionApply.clone().text());
    const revised=(await correctionApply.json()).session;
    assert.equal(revised.slotEnd-revised.slotStart,1440);
    assert.equal(revised.endedAt,manualSession.endedAt);

    const furniture = await json('/api/sessions/manual','POST',{
      hostId:'host-test',studioId:'studio-test',date:'2026-12-04',startTime:'08:00',endTime:'17:00',duration:1440,viewers:0,
    });
    assert.equal(furniture.status,200,await furniture.clone().text());
    const furnitureSession=(await furniture.json()).session;
    const furniturePath='/api/admin/session-correction/'+furnitureSession.id;
    const correctionToEvening={
      hostId:'host-test',studioId:'studio-test',duration:1440,
      startedAt:Date.parse('2026-12-04T14:00:00+07:00'),
      endedAt:Date.parse('2026-12-04T22:00:00+07:00'),
      reason:'Koreksi waktu live aktual',
    };
    const previewEvening=await json(furniturePath,'POST',{...correctionToEvening,action:'preview'});
    assert.equal(previewEvening.status,200,await previewEvening.clone().text());
    const evening=await previewEvening.json();
    assert.equal(evening.preview.after.startedAt,correctionToEvening.startedAt);
    assert.equal(evening.preview.after.endedAt,correctionToEvening.endedAt);
    const saveEvening=await json(furniturePath,'POST',{...correctionToEvening,action:'apply',key:evening.key});
    assert.equal(saveEvening.status,200,await saveEvening.clone().text());
    const reread=await send('/api/sessions?scope=all&month=2026-12');
    assert.equal(reread.status,200,await reread.clone().text());
    const saved=(await reread.json()).sessions.find((session:{id:string})=>session.id===furnitureSession.id);
    assert.equal(saved?.startedAt,correctionToEvening.startedAt);
    assert.equal(saved?.endedAt,correctionToEvening.endedAt);
    console.log('PASS: 08:00?17:00 corrected to 14:00?22:00 and persisted after a fresh HTTP read.');

    const adjacent=await json('/api/sessions/manual','POST',{
      hostId:'host-test',studioId:'studio-test',date:'2026-12-04',startTime:'22:00',endTime:'23:00',duration:60,viewers:0,
    });
    assert.equal(adjacent.status,200,await adjacent.clone().text());
    const overlapping=await json(furniturePath,'POST',{
      ...correctionToEvening,action:'preview',endedAt:Date.parse('2026-12-04T22:30:00+07:00'),
    });
    assert.equal(overlapping.status,409,await overlapping.clone().text());
    assert.match((await overlapping.json()).err,/bertabrakan/);
    const stale=await json(furniturePath,'POST',{
      ...correctionToEvening,action:'apply',endedAt:Date.parse('2026-12-04T21:45:00+07:00'),key:evening.key,
    });
    assert.equal(stale.status,409,await stale.clone().text());
    const afterRejections=await send('/api/sessions?scope=all&month=2026-12');
    const unchanged=(await afterRejections.json()).sessions.find((session:{id:string})=>session.id===furnitureSession.id);
    assert.equal(unchanged?.startedAt,correctionToEvening.startedAt);
    assert.equal(unchanged?.endedAt,correctionToEvening.endedAt);
    console.log('PASS: an overlapping edit and stale preview are rejected without changing saved times.');

    const filename = 'orders.xlsx';
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Export');
    sheet.addRow(['ID pesanan', 'ID SKU', 'Jenis Konten', 'Status penyelesaian pembayaran pesanan', 'GMV',
      'Tanggal pesanan', 'Mata uang', 'Total penghasilan akhir', 'Tanggal penyelesaian pembayaran komisi',
      'Nama toko', 'Nama produk', 'Produk terjual', 'Produk yang dikembalikan dananya', 'Perkiraan komisi standar']);
    sheet.addRow(['cross-month-order', 'sku', 'LIVE', 'Sudah dibayar', 1500, '2026-12-01 00:05:00', 'IDR',
      150, '2026-12-02 08:00:00', 'Test Store', 'Test Product', 1, 0, 150]);
    const upload = (contents: BlobPart, allowOverwriteVerified = false) => {
      const form = new FormData();
      form.set('studioId', 'studio-test');
      form.set('allowOverwriteVerified', String(allowOverwriteVerified));
      form.set('file', new Blob([contents]), filename);
      return { method: 'POST', body: form };
    };
    const bytes = new Uint8Array(Buffer.from(await workbook.xlsx.writeBuffer()));
    assert.equal((await send('/api/import/preview', upload(new Uint8Array(5 * 1024 * 1024 + 1)))).status, 413);
    const preview = await send('/api/import/preview', upload(bytes));
    assert.equal(preview.status, 200, await preview.clone().text());
    const commit = await send('/api/import/commit', upload(bytes));
    assert.equal(commit.status, 200, await commit.clone().text());
    assert.equal((await commit.json()).updatedSessions, 1);
    const [[credited]] = await control.query<RowDataPacket[]>(
      "SELECT actual_host_id, actual_session_id FROM tiktok_orders WHERE order_id='cross-month-order'",
    );
    assert.equal(credited.actual_host_id, 'host-test');
    assert.equal(credited.actual_session_id, 'session-test');


    const reportPath = '/api/reports?month=' + month;
    const statusPath = '/api/reports/status';
    const target = { hostId: 'host-test', month, targetGmv: 1000, targetSessions: 1 };
    assert.equal((await json('/api/targets', 'PUT', target)).status, 200);
    const hostReport = await (await send(reportPath, {}, hostToken)).json();
    assert.equal(hostReport.mine.totals.gmv, 1500);
    assert.doesNotMatch(JSON.stringify(hostReport), /"commission"\s*:/);
    assert.equal((await send(reportPath + '&format=csv', {}, hostToken)).status, 403);
    assert.equal((await json(statusPath, 'POST', { month, status: 'final' })).status, 409);
    const result = await json('/api/sessions/verify', 'POST', { ids: ['session-test', 'session-test'] });
    assert.equal((await result.json()).count, 1);
    const finalize = await json(statusPath, 'POST', { month, status: 'final' });
    assert.equal(finalize.status, 200, await finalize.clone().text());
    const before = await (await send(reportPath)).json();
    const csv = await (await send(reportPath + '&format=csv')).text();
    assert.equal(before.status.status, 'final');
    assert.equal(before.totals.gmv, 1500);
    assert.equal(before.topProducts[0].gmv, 1500);
    assert.equal(before.topProducts[0].commission, 150);
    assert.equal(before.topStores[0].gmv, 1500);
    assert.equal((await json('/api/targets', 'PUT', { ...target, targetGmv: 2000 })).status, 409);
    await control.query("UPDATE hosts SET name = 'Updated Host' WHERE id = 'host-test'");
    assert.deepEqual(await (await send(reportPath)).json(), before);
    assert.equal(await (await send(reportPath + '&format=csv')).text(), csv);
    const xlsx = await send(reportPath + '&format=xlsx');
    assert.equal(xlsx.status, 200);
    const exported = new ExcelJS.Workbook();
    await exported.xlsx.load(Buffer.from(await xlsx.arrayBuffer()) as unknown as Parameters<typeof exported.xlsx.load>[0]);
    assert.equal(exported.getWorksheet('Per Host')?.getCell('A2').value, 'Test Host');
    assert.equal((await json(statusPath, 'POST', { month, status: 'draft' })).status, 200);
    assert.equal((await json('/api/targets', 'PUT', { ...target, targetGmv: 2000 })).status, 200);
    const draft = await (await send(reportPath)).json();
    assert.equal(draft.perHost[0].host.name, 'Updated Host');

    const challenges = [1, 2, 3].map(() => randomBytes(24).toString('hex'));
    for (const id of challenges) {
      await control.execute(
        "INSERT INTO login_challenges (id,host_id,expires_at,attempts,created_at) VALUES (?,'admin-test',?,0,?)",
        [id, now + 600_000, now],
      );
    }
    const verify = (challenge: string, code: string) => json('/api/auth/2fa', 'POST', { challenge, code }, '');
    const sameChallenge = await Promise.all(challenges.slice(0, 2).map(() => verify(challenges[0], recoveryA)));
    assert.deepEqual(sameChallenge.map((res) => res.status).sort(), [200, 401]);
    const sameRecovery = await Promise.all(challenges.slice(1).map((id) => verify(id, recoveryB)));
    assert.deepEqual(sameRecovery.map((res) => res.status).sort(), [200, 401]);
    const [[counts]] = await control.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS sessions FROM auth_sessions WHERE host_id = 'admin-test'",
    );
    assert.equal(Number(counts.sessions), 3);
    const [[audit]] = await control.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS events FROM audit_log WHERE action = 'auth.login'",
    );
    assert.equal(Number(audit.events), 2);
    await control.execute(
      "INSERT INTO hosts (id,username,password_hash,name,initials,role,created_at,updated_at) VALUES ('host-backup','host-backup','unused','Backup Host','BH','host',?,?)",
      [now, now],
    );
    await control.execute(
      `INSERT INTO sessions (id,host_id,owner_uid,host_name,host_initials,studio_id,studio_name,date,slot_start,slot_end,started_at,ended_at,status,cover_of)
       VALUES ('backup-test','host-backup','host-backup','Backup Host','BH','studio-test','Test Studio','2026-11-30',1380,1440,?,?,'selesai','session-test')`,
      [Date.parse('2026-12-01T00:10:00+07:00'), Date.parse('2026-12-01T00:20:00+07:00')],
    );
    sheet.addRow(['backup-order', 'sku', 'LIVE', 'Sudah dibayar', 500, '2026-12-01 00:15:00', 'IDR',
      50, '2026-12-02 08:00:00', 'Test Store', 'Test Product', 1, 0, 50]);
    const backupImport = await send('/api/import/commit', upload(new Uint8Array(Buffer.from(await workbook.xlsx.writeBuffer())), true));
    assert.equal(backupImport.status, 200, await backupImport.clone().text());
    const [[backupCredit]] = await control.query<RowDataPacket[]>(
      "SELECT session_id, actual_session_id, actual_host_id FROM tiktok_orders WHERE order_id='backup-order'",
    );
    assert.equal(backupCredit.session_id, 'session-test');
    assert.equal(backupCredit.actual_session_id, 'backup-test');
    assert.equal(backupCredit.actual_host_id, 'host-backup');
    const creditedReport = await (await send(reportPath)).json();
    assert.equal(creditedReport.totals.gmv, 2000);
    assert.equal(creditedReport.perHost.find((row: {host:{id:string}}) => row.host.id === 'host-backup').agg.gmv, 500);
    assert.equal(creditedReport.perHost.find((row: {host:{id:string}}) => row.host.id === 'host-test').agg.gmv, 1500);

    const deleteBody={confirm:true,reason:'Sesi uji duplikat',expectedStartedAt:saved.startedAt,expectedEndedAt:saved.endedAt,expectedHostId:saved.hostId,expectedStudioId:saved.studioId};
    assert.equal((await json(furniturePath,'DELETE',{...deleteBody,confirm:false})).status,400);
    assert.equal((await json(furniturePath,'DELETE',{...deleteBody,expectedStartedAt:0})).status,409);
    assert.equal((await json(furniturePath,'DELETE',deleteBody,hostToken)).status,403);
    await control.execute(
      `INSERT INTO tiktok_orders (order_id,studio_id,session_id,actual_session_id,actual_host_id,order_at,order_date,
       slot_start,product_name,payment_status,gmv,imported_at)
       VALUES ('delete-order','studio-test',?,?,'host-test',?,'2026-12-04',840,'Test Product','Sudah dibayar',100,?)`,
      [saved.id,saved.id,saved.startedAt,now],
    );
    await control.query("INSERT INTO month_report_status (month,status,updated_at) VALUES ('2026-12','final',1)");
    assert.equal((await json(furniturePath,'DELETE',deleteBody)).status,409);
    await control.query("UPDATE month_report_status SET status='draft' WHERE month='2026-12'");
    const deleted=await json(furniturePath,'DELETE',deleteBody);
    assert.equal(deleted.status,200,await deleted.clone().text());
    assert.equal((await deleted.json()).releasedOrders,1);
    const [[retainedOrder]]=await control.query<RowDataPacket[]>(
      "SELECT session_id,actual_session_id,actual_host_id,gmv FROM tiktok_orders WHERE order_id='delete-order'",
    );
    assert.equal(retainedOrder.session_id,null);
    assert.equal(retainedOrder.actual_session_id,null);
    assert.equal(retainedOrder.actual_host_id,null);
    assert.equal(Number(retainedOrder.gmv),100);
    const [[deleteAudit]]=await control.execute<RowDataPacket[]>(
      "SELECT COUNT(*) AS count FROM audit_log WHERE action='session.delete' AND entity_id=?",[saved.id],
    );
    assert.equal(Number(deleteAudit.count),1);
    assert.equal((await json(furniturePath,'DELETE',deleteBody)).status,404);
    console.log('PASS: admin deletion preserves the order and audit, and rejects stale, unconfirmed, Host, and finalized requests.');

    const startBody = { action: 'start', studioId: 'studio-test', duration: 1440 };
    const starts = await Promise.all([adminToken, hostToken].map(token => json('/api/sessions', 'POST', startBody, token)));
    assert.deepEqual(starts.map(response => response.status).sort(), [200, 409]);
    const live = await starts.find(response => response.ok)!.json();
    assert.equal(live.session.slotEnd - live.session.slotStart, 1440);
    console.log('PASS: schema migration/readiness, upload limits, cross-month import, Host privacy, verification, final report and exports, concurrent 2FA consumption.');
  } finally {
    if (server && server.exitCode === null && server.signalCode === null) {
      const closed = once(server, 'exit');
      server.kill();
      await closed;
    }
    try {
      if (created) await control.query('DROP DATABASE ' + database);
    } finally {
      await control.end();
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Audit regression test failed.');
  process.exitCode = 1;
});
