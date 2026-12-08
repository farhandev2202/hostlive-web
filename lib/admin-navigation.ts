type SectionLink = { href: string; label: string; aliases?: readonly string[]; group?: string; localPeriod?: boolean };
type AdminSection = { id: string; label: string; links: readonly SectionLink[] };

export const adminSections: readonly AdminSection[] = [
  { id: 'dashboard', label: 'Dashboard', links: [{ href: '/dashboard', label: 'Ringkasan' }] },
  { id: 'operations', label: 'Operasional', links: [
    { href: '/dashboard/sessions', label: 'Sesi live' },
    { href: '/dashboard/hosts', label: 'Host' },
    { href: '/dashboard/studios', label: 'Studio & jadwal', aliases: ['/dashboard/schedule'] },
  ] },
  { id: 'sales', label: 'Penjualan', links: [
    { href: '/dashboard/analytics', label: 'Ringkasan' },
    { href: '/dashboard/orders', label: 'Pesanan' },
    { href: '/dashboard/supplier-sales', label: 'Penjualan Supplier' },
    { href: '/dashboard/tms', label: 'Data TMS', group: 'TMS' },
    { href: '/dashboard/tms-analytics', label: 'Analisis TMS', group: 'TMS' },
    { href: '/dashboard/analytics/ranking', label: 'Ranking', group: 'Laporan' },
    { href: '/dashboard/analytics-data', label: 'Analisis data', group: 'Laporan', localPeriod: true },
    { href: '/dashboard/periods', label: 'Perbandingan', group: 'Laporan', localPeriod: true },
    { href: '/dashboard/reports', label: 'Rekap bulanan', group: 'Laporan' },
  ] },
  { id: 'finance', label: 'Keuangan', links: [
    { href: '/dashboard/finance', label: 'Komisi & saldo' },
    { href: '/dashboard/finance/profit-loss', label: 'Laba Rugi' },
    { href: '/dashboard/finance/expenses', label: 'Biaya Operasional' },
    { href: '/dashboard/finance/cashbook', label: 'Buku Kas' },
    { href: '/dashboard/finance/assets', label: 'Aset' },
    { href: '/dashboard/finance/balance-sheet', label: 'Neraca' },
  ] },
  { id: 'suppliers', label: 'Supplier', links: [
    { href: '/dashboard/suppliers', label: 'Supplier', localPeriod: true },
    { href: '/dashboard/suppliers/samples', label: 'Sample', localPeriod: true },
  ] },
  { id: 'import', label: 'Import Data', links: [
    { href: '/dashboard/import', label: 'Upload Excel' },
    { href: '/dashboard/import-history', label: 'Riwayat' },
    { href: '/dashboard/reconciliation', label: 'Pencocokan GMV' },
    { href: '/dashboard/unmatched', label: 'Pesanan luar jam' },
  ] },
  { id: 'settings', label: 'Pengaturan', links: [
    { href: '/dashboard/accounts', label: 'Akun' },
    { href: '/dashboard/security', label: 'Keamanan' },
    { href: '/dashboard/telegram', label: 'Telegram Host', localPeriod: true },
    { href: '/dashboard/backup', label: 'Backup & restore' },
    { href: '/dashboard/audit', label: 'Audit log' },
  ] },
];

export function activeAdminLink(pathname: string) {
  const matches = adminSections.flatMap(section => section.links.flatMap(link =>
    [link.href, ...(link.aliases ?? [])].filter(path =>
      pathname === path || (path !== '/dashboard' && pathname.startsWith(path + '/')),
    ).map(path => ({ section, link, length: path.length })),
  ));
  return matches.sort((a, b) => b.length - a.length)[0] ?? null;
}

export function sectionTabs(section: AdminSection) {
  const tabs = new Map<string, { label: string; href: string; links: SectionLink[] }>();
  for (const link of section.links) {
    const label = link.group ?? link.label;
    const existing = tabs.get(label);
    if (existing) existing.links.push(link);
    else tabs.set(label, { label, href: link.href, links: [link] });
  }
  return [...tabs.values()];
}