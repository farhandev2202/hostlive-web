export type Role = 'host' | 'admin';
export type SessionStatus = 'berjalan' | 'menunggu_hasil' | 'selesai';

export interface Host {
  id: string;
  username: string | null;
  email: string | null;
  name: string;
  initials: string;
  role: Role;
  active: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

import type { StudioConfig } from './studio-config';
export interface Studio {
  dailyOperation?: import("./studio-adaptive").DailyOperation;
  workRules?:import("./studio-work-options").WorkRules;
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

export interface Session {
  id: string;
  hostId: string;
  ownerUid: string;
  hostName: string;
  hostInitials: string;
  studioId: string;
  studioName: string;
  date: string;
  slotStart: number;
  slotEnd: number;
  flexible?: boolean;
  startedAt: number;
  endedAt: number | null;
  viewers: number | null;
  gmv: number | null;
  commission: number | null;
  closings: number | null;
  status: SessionStatus;
  verified: boolean;
  coverOf: string | null;
  coversHostName: string | null;
  note: string | null;
}

export interface AuditEntry {
  id: number;
  at: number;
  actorId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  before: unknown | null;
  after: unknown | null;
}

export interface HostTarget {
  hostId: string;
  month: string;
  targetGmv: number;
  targetSessions: number;
  updatedAt: number;
}

export interface Aggregate {
  sessions: number;
  minutes: number;
  viewers: number;
  gmv: number;
  commission: number;
  closings: number;
  verified: number;
  backupSessions: number;
  backupMinutes: number;
}
