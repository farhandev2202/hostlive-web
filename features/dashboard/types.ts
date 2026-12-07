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
  verified: boolean;
  viewers?: number | null;
  gmv?: number | null;
  commission?: number | null;
  closings?: number | null;
}

import type {StudioConfig} from '@/lib/studio-config';
export interface Studio {
  dailyOperation?:import("@/lib/studio-adaptive").DailyOperation;
  config?:StudioConfig;
  campaigns?:import('@/lib/campaign').Campaign[];
  allowedHostIds?:string[]|null;
  id: string;
  name: string;
  active: boolean;
  openHour: number;
  closeHour: number;
  dates24h: string[];
}

export const HANGING_THRESHOLD_MS = 2 * 60 * 60 * 1000; // 2 jam
