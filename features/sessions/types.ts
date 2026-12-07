export interface Session {
  id: string;
  hostId: string;
  hostName: string;
  hostInitials: string;
  studioId: string;
  studioName: string;
  date: string;
  slotStart: number;
  slotEnd: number;
  flexible?:boolean;
  startedAt: number;
  endedAt: number | null;
  status: 'berjalan' | 'menunggu_hasil' | 'selesai';
  coverOf: string | null;
  coversHostName: string | null;
  viewers: number | null;
  gmv: number | null;
  commission: number | null;
  closings: number | null;
  verified: boolean;
  note: string | null;
}

export interface SessionFilters {
  month?: string;
  status?: 'berjalan' | 'menunggu_hasil' | 'selesai' | '';
}
