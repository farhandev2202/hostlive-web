import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { parseTiktokExcelBuffer } from '../lib/tiktok-import';
import { isContentScope } from '../lib/content-source';
import { salesPopulation } from '../lib/business-orders';

async function main(){
 assert.equal(isContentScope('showcase'),true);assert.equal(isContentScope('bogus'),false);
 assert.equal(salesPopulation({source:'all'}).operational,false);
 assert.equal(salesPopulation({source:'all',hostId:'host'}).operational,true);
 assert.equal(salesPopulation({source:'all',studioId:'studio'}).operational,true);
 assert.equal(salesPopulation({}).source,'live');
 const wb=new ExcelJS.Workbook(),sheet=wb.addWorksheet('Export');
 sheet.addRow(['ID pesanan','ID SKU','Jenis Konten','Status penyelesaian pembayaran pesanan','GMV','Tanggal pesanan','Mata uang','Total penghasilan akhir','Tanggal penyelesaian pembayaran komisi','Nama toko','Nama produk','Produk terjual','Produk yang dikembalikan dananya','Perkiraan komisi standar']);
 sheet.addRow(['test-live','a','LIVE','Sudah dibayar',1000,'2026-11-01 08:00:00','IDR',0,'2026-11-02 08:00:00','Toko A','Produk A',1,0,20]);
 sheet.addRow(['test-video','a','Video','AwaitingPayment',2000,'2026-11-01 09:00:00','IDR','','','Toko B','Produk B',2,0,200]);
 sheet.addRow(['test-video','b','Video','Dalam proses',500,'2026-11-01 09:00:00','IDR','','','Toko B','Produk C',1,0,50]);
 sheet.addRow(['test-showcase','a','Showcase','Tidak Memenuhi Syarat',900,'2026-11-01 10:00:00','IDR','','','Toko B','Produk D',3,0,100]);
 const report=await parseTiktokExcelBuffer(Buffer.from(await wb.xlsx.writeBuffer()));
 assert.equal(report.liveOrders.length,1);
 assert.deepEqual(report.financeOrders.map(x=>x.source),['live','video','video','showcase']);
 assert.deepEqual(report.financeOrders.map(x=>x.status),['paid','pending','pending','tms']);
 assert.equal(report.financeOrders[0].actual,0);
 assert.equal(report.financeOrders[1].qty,2);
 assert.equal(new Set(report.financeOrders.map(x=>x.key)).size,4);
 console.log('PASS: actual Excel parser separates LIVE, Video, Showcase and order+SKU; host remains LIVE.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
