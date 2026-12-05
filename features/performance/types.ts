export interface Session {
  id: string;
  date: string;
  studioName?: string;
  slotStart?: number;
  slotEnd?: number;
  startedAt?: number;
  endedAt?: number | null;
  viewers: number | null;
  gmv: number | null;
  commission: number | null;
  closings: number | null;
  status: string;
  coverOf?: string | null;
}

export interface Target {
  hostId: string;
  month: string;
  targetGmv: number;
  targetSessions: number;
}
