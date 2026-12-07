import type { RowDataPacket } from 'mysql2/promise';
import type { Host, Session, Studio } from './types';
import {defaultStudioConfig} from './studio-config';

const jsonArr = (v: unknown): string[] => {
  if (Array.isArray(v)) return v as string[];
  if (typeof v === 'string') {
    try {
      const p = JSON.parse(v);
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return [];
};

export function mapHost(r: RowDataPacket): Host {
  return {
    id: r.id,
    username: r.username ?? null,
    email: r.email ?? null,
    name: r.name,
    initials: r.initials,
    role: r.role,
    active: !!r.active,
    archived: !!r.archived,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  };
}

export function mapStudio(r: RowDataPacket): Studio {
  return {
    id: r.id,
    name: r.name,
    archived: !!r.archived,
    campaigns: r.campaigns_json==null?[]:typeof r.campaigns_json==='string'?JSON.parse(r.campaigns_json):r.campaigns_json,
    config: r.config_json==null?defaultStudioConfig():typeof r.config_json==='string'?JSON.parse(r.config_json):r.config_json,
    sortOrder: Number(r.sort_order),
    openHour: Number(r.open_hour),
    closeHour: Number(r.close_hour),
    dates24h: jsonArr(r.dates_24h_json),
    allowedHostIds: r.allowed_hosts_json == null ? null : jsonArr(r.allowed_hosts_json),
    active: !!r.active,
  };
}

export function mapSession(r: RowDataPacket): Session {
  return {
    id: r.id,
    hostId: r.host_id,
    ownerUid: r.owner_uid,
    hostName: r.host_name,
    hostInitials: r.host_initials,
    studioId: r.studio_id,
    studioName: r.studio_name,
    date: r.date,
    slotStart: Number(r.slot_start),
    slotEnd: Number(r.slot_end),
    flexible: !!r.flexible_session,
    startedAt: Number(r.started_at),
    endedAt: r.ended_at == null ? null : Number(r.ended_at),
    viewers: r.viewers == null ? null : Number(r.viewers),
    gmv: r.gmv == null ? null : Number(r.gmv),
    commission: r.commission == null ? null : Number(r.commission),
    closings: r.closings == null ? null : Number(r.closings),
    status: r.status,
    verified: !!r.verified,
    coverOf: r.cover_of ?? null,
    coversHostName: r.covers_host_name ?? null,
    note: r.note ?? null,
  };
}
