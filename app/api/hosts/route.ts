import bcrypt from 'bcryptjs';
import type { RowDataPacket } from 'mysql2/promise';
import { getPool, isDuplicateKey } from '@/lib/db';
import { requireUser, requireAdmin, ok, fail, readJson } from '@/lib/http';
import { loadHosts } from '@/lib/queries';
import { parseHostName, parseUsername, parseEmail, parseNewPassword, initialsOf, parseRole } from '@/lib/validate';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const r = await requireUser();
  if (r.error) return r.error;
  const user = r.user;
  const all = await loadHosts();
  if ((user.role === 'admin' || user.role === 'owner')) return ok({ hosts: all });
  // Non-admin: hanya host aktif & tidak diarsipkan, tanpa email (PRD bagian 2)
  const hosts = all
    .filter((h) => h.active && !h.archived)
    .map((h) => ({ id: h.id, name: h.name, initials: h.initials, role: h.role, active: h.active }));
  return ok({ hosts });
}

export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const user = r.user;
  const body = await readJson(req);

  const name = parseHostName(body.name);
  if (!name) return fail('Nama harus 2-60 karakter.', 400);
  const username = parseUsername(body.username);
  if (!username) return fail('Username 3-32 karakter: huruf, angka, titik, garis bawah, atau strip.', 400);
  const password = parseNewPassword(body.password);
  if (!password) return fail('Password minimal 12 karakter dan harus mengandung huruf serta angka.', 400);
  // Perbaikan PRD 16.2: email divalidasi di server, bukan hanya klien.
  const email = parseEmail(body.email);
  if (!email.ok) return fail('Format email tidak valid.', 400);
  const role = body.role === undefined ? 'host' : parseRole(body.role);
  if (!role) return fail('Role harus host, admin atau owner.', 400);
  const now = Date.now();
  const id = 'host_' + now + '_' + Math.random().toString(36).slice(2, 8);
  const hash = bcrypt.hashSync(password, 10);
  const conn = await getPool().getConnection();
  let committed = false;
  let ownerLock = false;
  try {
    if (role === 'owner') {
      const [locks] = await conn.query<RowDataPacket[]>("SELECT GET_LOCK(CONCAT('hl-owner:', LEFT(SHA2(DATABASE(),256),48)), 5) AS acquired");
      ownerLock = Number(locks[0]?.acquired) === 1;
      if (!ownerLock) return fail('Pembuatan Owner sedang diproses. Coba lagi.', 409);
    }
    await conn.beginTransaction();
    // Recheck actor privileges in the transaction; Owner creation is serialized separately.
    const [actors] = await conn.query<RowDataPacket[]>('SELECT role, active, archived FROM hosts WHERE id = ? FOR UPDATE', [user.id]);
    const actor = actors[0];
    if (!actor || !actor.active || actor.archived || !['admin','owner'].includes(actor.role)) return fail('Akses ditolak.', 403);
    if (actor.role !== 'owner' && role === 'owner') {
      const [counts] = await conn.query<RowDataPacket[]>("SELECT COUNT(*) AS owners FROM hosts WHERE role='owner'");
      if (Number(counts[0]?.owners || 0) !== 0) return fail('Hanya Owner yang dapat menambahkan Owner berikutnya.', 403);
    }
    const [dup] = await conn.query<RowDataPacket[]>('SELECT id FROM hosts WHERE username = ? COLLATE utf8mb4_0900_ai_ci LIMIT 1', [username]);
    if (dup.length) return fail('Username sudah dipakai.', 409);
    await conn.execute('INSERT INTO hosts (id, username, password_hash, email, name, initials, role, active, archived, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)', [id, username, hash, email.value, name, initialsOf(name), role, now, now]);
    await conn.commit(); committed = true;
  } catch (e) {
    if (isDuplicateKey(e)) return fail('Username sudah dipakai.', 409);
    throw e;
  } finally {
    try {
      if (!committed) await conn.rollback();
    } finally {
      try {
        if (ownerLock) await conn.query("SELECT RELEASE_LOCK(CONCAT('hl-owner:', LEFT(SHA2(DATABASE(),256),48)))");
      } finally { conn.release(); }
    }
  }
  await writeAudit({
    actor: user,
    action: 'host.create',
    entityType: 'host',
    entityId: id,
    summary: `Buat ${role} ${name} (${username})`,
    after: { name, username, email: email.value, role },
  });
  return ok({ host: { id, name, username } });
}
