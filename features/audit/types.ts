export interface AuditEntry {
  id: number;
  at: number;
  actorId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  before: any;
  after: any;
}

export interface AuditFilters {
  entityType?: string;
  entityId?: string;
  limit?: number;
}
