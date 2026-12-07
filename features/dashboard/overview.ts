export type DashboardTrendPoint = { date: string; gmv: number };
export type DashboardOverview = {
  trend: DashboardTrendPoint[] | null;
  finalIncome: number | null;
  business?: {gmv:number;orders:number}|null;
};

export function dailySalesPoints(rows: DashboardTrendPoint[], month: string, today: string) {
  const [year, selectedMonth] = month.split('-').map(Number);
  const days = new Date(Date.UTC(year, selectedMonth, 0)).getUTCDate();
  const last = month > today.slice(0, 7) ? 0
    : month === today.slice(0, 7) ? Math.min(days, Number(today.slice(-2))) : days;
  const byDate = new Map(rows.map(row => [row.date, row.gmv]));
  if (!rows.length) return [];
  return Array.from({ length: last }, (_, index) => {
    const label = String(index + 1).padStart(2, '0');
    const date = month + '-' + label;
    return { label, detail: date, value: byDate.get(date) ?? 0 };
  });
}
