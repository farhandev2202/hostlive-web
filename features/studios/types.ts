import type { StudioConfig } from '@/lib/studio-config';
export interface Studio {
  dailyOperation?:import("@/lib/studio-adaptive").DailyOperation;
  archived?: boolean;
  campaigns?: import('@/lib/campaign').Campaign[];
  config?: StudioConfig;
  id: string;
  name: string;
  sortOrder: number;
  openHour: number;
  closeHour: number;
  dates24h: string[];
  allowedHostIds: string[] | null;
  active: boolean;
}

export interface CreateStudioData {
  name: string;
  openHour: number;
  closeHour: number;
  dates24h: string[];
  allowedHostIds: string[] | null;
  active: 0 | 1;
}

export interface UpdateStudioData {
  id: string;
  name: string;
  openHour: number;
  closeHour: number;
  dates24h: string[];
  allowedHostIds: string[] | null;
  active: 0 | 1;
  order: number;
}
