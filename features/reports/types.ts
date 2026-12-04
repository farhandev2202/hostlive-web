export interface HostReport {
  hostId: string;
  hostName: string;
  active: boolean;
  sessions: number;
  backupSessions: number;
  minutes: number;
  backupMinutes: number;
  viewers: number;
  gmv: number;
  commission: number;
  closings: number;
  verified: number;
}

export interface LeaderboardEntry {
  name: string;
  count: number;
  minutes: number;
}

export interface Leaderboard {
  covering: LeaderboardEntry[];
  covered: LeaderboardEntry[];
}

export interface Target {
  hostId: string;
  month: string;
  targetGmv: number;
  targetSessions: number;
}

export interface SetTargetData {
  hostId: string;
  month: string;
  targetGmv: number;
  targetSessions: number;
}

export interface DailyPoint {
  date: string;
  gmv: number;
  commission: number;
  sessions: number;
  closings: number;
}

export interface StudioShare {
  name: string;
  gmv: number;
  commission: number;
  sessions: number;
}

export interface WeeklyPoint {
  week: string;
  gmv: number;
  sessions: number;
  commission: number;
}

export interface QualitySummary {
  unverifiedSessions: number;
  sessionsWithoutResult: number;
  unmatchedOrders: number;
  unmatchedGmv: number;
  adjustments: number;
  adjustmentsGap: number;
}

export interface ProductSummary {
  productName: string;
  storeName: string;
  orders: number;
  qty: number;
  gmv: number;
  commission: number;
  hosts: number;
}

export interface StoreSummary {
  storeName: string;
  orders: number;
  qty: number;
  gmv: number;
  commission: number;
  hosts: number;
}

export interface TargetSummary {
  targetGmv: number;
  targetSessions: number;
  achievedGmv: number;
  achievementPct: number;
  hostsWithTarget: number;
  hostsBelowTarget: number;
  hostsWithoutTarget: number;
}

export interface ReportInsights {
  bestDay: DailyPoint | null;
  worstDay: DailyPoint | null;
  projectedGmv: number;
  elapsedDays: number;
  totalDays: number;
  topGrowth: { name: string; current: number; previous: number; delta: number; pct: number } | null;
  topDecline: { name: string; current: number; previous: number; delta: number; pct: number } | null;
  gmvPerHour: { name: string; value: number; minutes: number } | null;
}

export interface ReportStatus {
  status: 'draft' | 'final' | string;
  note: string | null;
  finalizedBy: string | null;
  finalizedAt: number | null;
}
