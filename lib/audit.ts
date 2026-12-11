import { execute } from './db';
import type { Host } from './types';
import type { PoolConnection } from 'mysql2/promise';

/**
 * Tulis audit log (PRD 7.11). Error ditelan dan dicatat ke console supaya
 * aksi utama tidak ikut gagal.
 */
export async function writeAudit(opts: {
  actor: Host;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  before?: unknown;
  after?: unknown;
}, connection?: PoolConnection): Promise<void> {
  const write = connection ? connection.execute.bind(connection) : execute;
  try {
    await write(
      `INSERT INTO audit_log (at, actor_id, actor_name, action, entity_type, entity_id, summary, before_json, after_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        Date.now(),
        opts.actor.id,
        opts.actor.name,
        opts.action,
        opts.entityType,
        String(opts.entityId).slice(0, 128),
        String(opts.summary).slice(0, 300),
        opts.before === undefined ? null : JSON.stringify(opts.before),
        opts.after === undefined ? null : JSON.stringify(opts.after),
      ],
    );
  } catch (e) {
    if (connection) throw e;
    console.error('[audit] gagal menulis audit', e);
  }
}
