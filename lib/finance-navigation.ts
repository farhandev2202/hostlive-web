export const commissionViews = [
  { id: 'orders', label: 'Semua komisi' },
  { id: 'paid', label: 'Sudah dibayar' },
  { id: 'pending', label: 'Belum dibayar' },
  { id: 'backlog', label: 'Tertunda bulan sebelumnya' },
  { id: 'review', label: 'Perlu ditinjau' },
  { id: 'live', label: 'Komisi LIVE' },
  { id: 'video', label: 'Komisi Video' },
  { id: 'showcase', label: 'Komisi Showcase' },
] as const;

export type FinanceTab = 'overview' | 'withdrawals' | typeof commissionViews[number]['id'];
export type FinanceSection = 'overview' | 'orders' | 'withdrawals';

export function financeSection(tab: FinanceTab): FinanceSection {
  return tab === 'overview' || tab === 'withdrawals' ? tab : 'orders';
}
