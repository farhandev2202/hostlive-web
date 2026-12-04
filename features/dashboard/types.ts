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
  startedAt: number;
  endedAt: number | null;
  status: 'berjalan' | 'menunggu_hasil' | 'selesai';
  coverOf: string | null;
  coversHostName: string | null;
  verified: boolean;
  viewers?: number | null;
  gmv?: number | null;
  closings?: number | null;
}

export interface Studio {
  id: string;
  name: string;
  active: boolean;
}

export const HANGING_THRESHOLD_MS = 2 * 60 * 60 * 1000; // 2 jam
