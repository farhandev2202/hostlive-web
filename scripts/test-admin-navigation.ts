import assert from 'node:assert/strict';
import { adminSections, activeAdminLink, sectionTabs } from '../lib/admin-navigation';

assert.equal(adminSections.length, 7);
assert.equal(new Set(adminSections.flatMap(s => s.links.map(l => l.href))).size, adminSections.flatMap(s => s.links).length);
for (const section of adminSections) {
  for (const link of section.links) {
    assert.equal(activeAdminLink(link.href)?.section.id, section.id, link.href);
    assert.equal(activeAdminLink(link.href)?.link.href, link.href);
  }
}
assert.equal(activeAdminLink('/dashboard/analytics/ranking')?.link.label, 'Ranking');
assert.equal(activeAdminLink('/dashboard/analytics-data')?.link.label, 'Analisis data');
assert.equal(activeAdminLink('/dashboard/hosts/example')?.link.label, 'Host');
assert.equal(activeAdminLink('/dashboard/studios/example')?.link.label, 'Studio & jadwal');
assert.equal(activeAdminLink('/dashboard/schedule')?.link.href, '/dashboard/studios');
assert.equal(activeAdminLink('/host'), null);
assert.equal(activeAdminLink('/dashboard/unknown'), null);
const sales = adminSections.find(section => section.id === 'sales')!;
const tabs = sectionTabs(sales);
assert.deepEqual(tabs.map(tab => tab.label), ['Ringkasan', 'Pesanan', 'Penjualan Supplier', 'TMS', 'Laporan']);
assert.equal(activeAdminLink('/dashboard/supplier-sales')?.link.label, 'Penjualan Supplier');
assert.equal(tabs.find(tab => tab.label === 'TMS')?.links.length, 2);
assert.equal(tabs.find(tab => tab.label === 'Laporan')?.links.length, 4);
assert.equal(tabs.flatMap(tab => tab.links).length, sales.links.length);
assert.equal(activeAdminLink('/dashboard/finance')?.section.id, 'finance');
assert.equal(activeAdminLink('/dashboard/finance/profit-loss')?.link.label, 'Laba Rugi');
assert.equal(activeAdminLink('/dashboard/finance/expenses')?.link.label, 'Biaya Operasional');
assert.deepEqual(sectionTabs(adminSections.find(s=>s.id==='finance')!).map(t=>t.label), ['Komisi & saldo','Laba Rugi','Biaya Operasional','Buku Kas','Aset','Neraca']);
assert.equal(adminSections.some(section => section.id === 'finance'), true);
assert.equal(activeAdminLink('/dashboard/periods')?.link.localPeriod, true);
assert.equal(activeAdminLink('/dashboard/analytics-data')?.link.localPeriod, true);
assert.equal(activeAdminLink('/dashboard/reports')?.link.localPeriod, undefined);
assert.equal(activeAdminLink('/dashboard/analytics/ranking')?.link.localPeriod, undefined);
assert.equal(activeAdminLink('/dashboard/suppliers')?.link.label, 'Supplier');
assert.equal(activeAdminLink('/dashboard/suppliers/samples')?.link.label, 'Sample');
assert.equal(activeAdminLink('/dashboard/suppliers/samples')?.section.id, 'suppliers');
assert.equal(activeAdminLink('/dashboard/suppliers/samples')?.link.localPeriod, true);
assert.equal(activeAdminLink('/dashboard/telegram')?.section.id,'settings');
console.log('PASS: seven sections, supplier navigation, unique routes and aliases.');
