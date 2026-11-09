import { db, type LiveSession, type Schedule, type Studio, type User } from "./db";
import { monthRange } from "./time";

// ponytail: node:sqlite rows have a null prototype and cannot cross the
// server/client boundary. Plain-copy only the rows handed to client components.
const plain = <T>(rows: T[]): T[] => rows.map((r) => ({ ...r }));

export function studios(): Studio[] {
  return plain(db().prepare("SELECT * FROM studios ORDER BY id").all() as Studio[]);
}

export function hosts(onlyActive = false): User[] {
  const sql = onlyActive
    ? "SELECT * FROM users WHERE role = 'host' AND active = 1 ORDER BY name"
    : "SELECT * FROM users WHERE role = 'host' ORDER BY active DESC, name";
  return plain(db().prepare(sql).all() as User[]);
}

export function userById(id: number): User | undefined {
  return db().prepare("SELECT * FROM users WHERE id = ?").get(id) as User | undefined;
}

export function emailTaken(email: string, exceptId?: number): boolean {
  const row = db()
    .prepare("SELECT id FROM users WHERE lower(email) = lower(?)")
    .get(email.trim()) as { id: number } | undefined;
  return !!row && row.id !== exceptId;
}

export function openSessionOf(userId: number): LiveSession | undefined {
  return db()
    .prepare(
      "SELECT * FROM sessions WHERE user_id = ? AND status IN ('berjalan','menunggu_hasil') ORDER BY id DESC LIMIT 1",
    )
    .get(userId) as LiveSession | undefined;
}

export function sessionById(id: number): LiveSession | undefined {
  return db().prepare("SELECT * FROM sessions WHERE id = ?").get(id) as LiveSession | undefined;
}

export function sessionAt(studioId: number, date: string, slotStart: string): LiveSession | undefined {
  return db()
    .prepare("SELECT * FROM sessions WHERE studio_id = ? AND date = ? AND slot_start = ?")
    .get(studioId, date, slotStart) as LiveSession | undefined;
}

export function liveSessions(): (LiveSession & { host: string; studio: string; initials: string })[] {
  return db()
    .prepare(
      `SELECT s.*, u.name AS host, u.initials, st.name AS studio
       FROM sessions s JOIN users u ON u.id = s.user_id JOIN studios st ON st.id = s.studio_id
       WHERE s.status IN ('berjalan','menunggu_hasil') ORDER BY s.started_at DESC`,
    )
    .all() as never;
}

export function hangingSessions(): (LiveSession & { host: string; studio: string })[] {
  return db()
    .prepare(
      `SELECT s.*, u.name AS host, st.name AS studio
       FROM sessions s JOIN users u ON u.id = s.user_id JOIN studios st ON st.id = s.studio_id
       WHERE s.status IN ('berjalan','menunggu_hasil') ORDER BY s.started_at`,
    )
    .all() as never;
}

export type SessionRow = LiveSession & {
  host: string;
  studio: string;
  initials: string;
};

export function sessionsOfMonth(userId: number, month: string): SessionRow[] {
  const [from, to] = monthRange(month);
  return db()
    .prepare(
      `SELECT s.*, u.name AS host, u.initials, st.name AS studio
       FROM sessions s JOIN users u ON u.id = s.user_id JOIN studios st ON st.id = s.studio_id
       WHERE s.user_id = ? AND s.date BETWEEN ? AND ? AND s.status = 'selesai'
       ORDER BY s.date DESC, s.slot_start DESC`,
    )
    .all(userId, from, to) as never;
}

export type SessionFilter = {
  date?: string;
  hostId?: number;
  studioId?: number;
  status?: string;
  verified?: string;
};

export function searchSessions(f: SessionFilter): SessionRow[] {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (f.date) {
    where.push("s.date = ?");
    args.push(f.date);
  }
  if (f.hostId) {
    where.push("s.user_id = ?");
    args.push(f.hostId);
  }
  if (f.studioId) {
    where.push("s.studio_id = ?");
    args.push(f.studioId);
  }
  if (f.status) {
    where.push("s.status = ?");
    args.push(f.status);
  }
  if (f.verified) {
    where.push("s.verified = ?");
    args.push(f.verified === "sudah" ? 1 : 0);
  }
  const sql = `SELECT s.*, u.name AS host, u.initials, st.name AS studio
    FROM sessions s JOIN users u ON u.id = s.user_id JOIN studios st ON st.id = s.studio_id
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY s.date DESC, s.slot_start DESC LIMIT 300`;
  return db().prepare(sql).all(...args) as never;
}

export function sessionsOnDate(date: string): SessionRow[] {
  return db()
    .prepare(
      `SELECT s.*, u.name AS host, u.initials, st.name AS studio
       FROM sessions s JOIN users u ON u.id = s.user_id JOIN studios st ON st.id = s.studio_id
       WHERE s.date = ? ORDER BY s.slot_start`,
    )
    .all(date) as never;
}

export function schedulesOnDate(date: string): (Schedule & { host: string; studio: string; initials: string })[] {
  return db()
    .prepare(
      `SELECT sc.*, u.name AS host, u.initials, st.name AS studio
       FROM schedules sc JOIN users u ON u.id = sc.user_id JOIN studios st ON st.id = sc.studio_id
       WHERE sc.date = ? ORDER BY sc.slot_start`,
    )
    .all(date) as never;
}

export function schedulesOfHost(userId: number, from: string, to?: string): (Schedule & {
  studio: string;
  status: string;
})[] {
  const sql = `SELECT sc.*, st.name AS studio FROM schedules sc
    JOIN studios st ON st.id = sc.studio_id
    WHERE sc.user_id = ? AND sc.date >= ? ${to ? "AND sc.date <= ?" : ""}
    ORDER BY sc.date, sc.slot_start LIMIT 50`;
  const args = to ? [userId, from, to] : [userId, from];
  return db().prepare(sql).all(...args) as never;
}

export function scheduleOwnerCount(date: string): number {
  const row = db()
    .prepare("SELECT COUNT(DISTINCT user_id) AS n FROM schedules WHERE date = ?")
    .get(date) as { n: number };
  return row.n;
}

export function scheduleByCell(studioId: number, date: string, slotStart: string): Schedule | undefined {
  return db()
    .prepare("SELECT * FROM schedules WHERE studio_id = ? AND date = ? AND slot_start = ?")
    .get(studioId, date, slotStart) as Schedule | undefined;
}

export function hostClash(userId: number, date: string, slotStart: string, studioId: number): boolean {
  const row = db()
    .prepare("SELECT id FROM schedules WHERE user_id = ? AND date = ? AND slot_start = ? AND studio_id <> ?")
    .get(userId, date, slotStart, studioId) as { id: number } | undefined;
  return !!row;
}

export type Aggregate = {
  sessions: number;
  minutes: number;
  viewers: number;
  gmv: number;
  commission: number;
  closings: number;
  verified: number;
};

const EMPTY: Aggregate = { sessions: 0, minutes: 0, viewers: 0, gmv: 0, commission: 0, closings: 0, verified: 0 };

export function aggregate(range: [string, string], userId?: number): Aggregate {
  const sql = `SELECT COUNT(*) AS sessions,
      COALESCE(SUM(ended_at - started_at), 0) AS ms,
      COALESCE(SUM(viewers), 0) AS viewers,
      COALESCE(SUM(gmv), 0) AS gmv,
      COALESCE(SUM(commission), 0) AS commission,
      COALESCE(SUM(closings), 0) AS closings,
      COALESCE(SUM(verified), 0) AS verified
    FROM sessions WHERE status = 'selesai' AND date BETWEEN ? AND ? ${userId ? "AND user_id = ?" : ""}`;
  const row = db()
    .prepare(sql)
    .get(...(userId ? [range[0], range[1], userId] : [range[0], range[1]])) as Record<string, number>;
  return {
    sessions: row.sessions,
    minutes: Math.round(row.ms / 60_000),
    viewers: row.viewers,
    gmv: row.gmv,
    commission: row.commission,
    closings: row.closings,
    verified: row.verified,
  };
}

export function dailyAggregate(userId: number, month: string): (Aggregate & { date: string })[] {
  const [from, to] = monthRange(month);
  return db()
    .prepare(
      `SELECT date, COUNT(*) AS sessions,
        COALESCE(SUM(ended_at - started_at), 0) AS ms,
        COALESCE(SUM(viewers), 0) AS viewers,
        COALESCE(SUM(gmv), 0) AS gmv,
        COALESCE(SUM(commission), 0) AS commission,
        COALESCE(SUM(closings), 0) AS closings,
        COALESCE(SUM(verified), 0) AS verified
       FROM sessions WHERE user_id = ? AND status = 'selesai' AND date BETWEEN ? AND ?
       GROUP BY date ORDER BY date DESC`,
    )
    .all(userId, from, to)
    .map((r) => {
      const row = r as Record<string, number | string>;
      return {
        date: String(row.date),
        sessions: Number(row.sessions),
        minutes: Math.round(Number(row.ms) / 60_000),
        viewers: Number(row.viewers),
        gmv: Number(row.gmv),
        commission: Number(row.commission),
        closings: Number(row.closings),
        verified: Number(row.verified),
      };
    });
}

export function perHostReport(month: string): (Aggregate & { id: number; name: string; email: string })[] {
  const [from, to] = monthRange(month);
  return db()
    .prepare(
      `SELECT u.id, u.name, u.email,
        COUNT(s.id) AS sessions,
        COALESCE(SUM(s.ended_at - s.started_at), 0) AS ms,
        COALESCE(SUM(s.viewers), 0) AS viewers,
        COALESCE(SUM(s.gmv), 0) AS gmv,
        COALESCE(SUM(s.commission), 0) AS commission,
        COALESCE(SUM(s.closings), 0) AS closings,
        COALESCE(SUM(s.verified), 0) AS verified
       FROM users u LEFT JOIN sessions s
         ON s.user_id = u.id AND s.status = 'selesai' AND s.date BETWEEN ? AND ?
       WHERE u.role = 'host'
       GROUP BY u.id ORDER BY gmv DESC, u.name`,
    )
    .all(from, to)
    .map((r) => {
      const row = r as Record<string, number | string>;
      return {
        id: Number(row.id),
        name: String(row.name),
        email: String(row.email),
        sessions: Number(row.sessions),
        minutes: Math.round(Number(row.ms) / 60_000),
        viewers: Number(row.viewers),
        gmv: Number(row.gmv),
        commission: Number(row.commission),
        closings: Number(row.closings),
        verified: Number(row.verified),
      };
    });
}

export function unverifiedCount(): number {
  const row = db()
    .prepare("SELECT COUNT(*) AS n FROM sessions WHERE status = 'selesai' AND verified = 0")
    .get() as { n: number };
  return row.n;
}

export function completedCountOf(userId: number): number {
  const row = db()
    .prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND status = 'selesai'")
    .get(userId) as { n: number };
  return row.n;
}

export { EMPTY as EMPTY_AGGREGATE };
