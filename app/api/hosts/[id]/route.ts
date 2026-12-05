import bcrypt from 'bcryptjs';
import type { RowDataPacket } from 'mysql2/promise';
import { query, execute, getPool } from '@/lib/db';
import { requireUser, ok, fail, readJson } from '@/lib/http';
import { loadHostById } from '@/lib/queries';
import { revokeHostTokens } from '@/lib/auth';
import { parseHostName, parseUsername, parseEmail, parseNewPassword, initialsOf, isValidId, parseRole } from '@/lib/validate';
import { writeAudit } from '@/lib/audit';
import { rateLimit, resetRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const r = await requireUser();
  if (r.error) return r.error;
  const user = r.user;
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail('ID tidak valid.', 400);
  const target = await loadHostById(id);
  if (!target) return fail('Host tidak ditemukan.', 404);
  const body = await readJson(req);

  // Admin can reset an Owner's password and edit name/email, but not role, username, status or 2FA.
  if (user.role === 'admin' && target.role === 'owner') {
    if (target.archived) return fail('Akun diarsipkan.', 400);
    if (Object.keys(body).some(key => !['name','email','password'].includes(key))) return fail('Admin hanya dapat mengubah nama, email, dan password Owner.', 403);
    const name = body.name === undefined ? target.name : parseHostName(body.name);
    const email = body.email === undefined ? {ok:true,value:target.email || null} : parseEmail(body.email);
    if (!name) return fail('Nama harus 2-60 karakter.', 400);
    if (!email.ok) return fail('Format email tidak valid.', 400);
    const reset = body.password !== undefined && body.password !== '';
    const password = reset ? parseNewPassword(body.password) : null;
    if (reset && !password) return fail('Password baru minimal 12 karakter dan harus mengandung huruf serta angka.', 400);
    const hash = password ? await bcrypt.hash(password, 10) : null;
    const conn = await getPool().getConnection();
    let committed = false;
    try {
      await conn.beginTransaction();
      const [actors] = await conn.query<RowDataPacket[]>('SELECT role,active,archived FROM hosts WHERE id = ? FOR UPDATE',[user.id]);
      if (!actors[0] || actors[0].role !== 'admin' || !actors[0].active || actors[0].archived) return fail('Akses ditolak.',403);
      const [targets] = await conn.query<RowDataPacket[]>("SELECT name,email FROM hosts WHERE id=? AND role='owner' AND archived=0 FOR UPDATE",[id]);
      if (!targets.length) return fail('Akun berubah. Muat ulang daftar akun.',409);
      const previous = targets[0];
      const nextName = body.name === undefined ? String(previous.name) : name;
      const nextEmail = body.email === undefined ? previous.email : email.value;
      const now = Date.now();
      if (hash) {
        await conn.execute('UPDATE hosts SET name=?, initials=?, email=?, password_hash=?, updated_at=? WHERE id=?',[nextName,initialsOf(nextName),nextEmail,hash,now,id]);
        await conn.execute('DELETE FROM auth_sessions WHERE host_id=?',[id]);
        await conn.execute('DELETE FROM login_challenges WHERE host_id=?',[id]);
      } else {
        await conn.execute('UPDATE hosts SET name=?, initials=?, email=?, updated_at=? WHERE id=?',[nextName,initialsOf(nextName),nextEmail,now,id]);
      }
      await conn.execute('INSERT INTO audit_log (at,actor_id,actor_name,action,entity_type,entity_id,summary,before_json,after_json) VALUES (?,?,?,?,?,?,?,?,?)',[now,user.id,user.name,hash?'host.resetPassword':'host.update','host',id,(hash?'Reset password Owner: ':'Ubah identitas Owner: ')+String(previous.name),JSON.stringify({name:previous.name,email:previous.email}),JSON.stringify({name:nextName,email:nextEmail,passwordReset:!!hash})]);
      await conn.commit(); committed = true;
    } finally {
      try { if (!committed) await conn.rollback(); } finally { conn.release(); }
    }
    return ok({host:await loadHostById(id)});
  }
  const isAdmin = user.role === 'admin' || user.role === 'owner';
  if (user.role === 'admin' && target.role !== 'host' && target.id !== user.id) return fail('Hanya Owner yang dapat mengelola akun pengelola lain.', 403);
  if (!isAdmin && user.id !== id) return fail('Akses ditolak.', 403);

  // Host hanya boleh mengubah nama atau password sendiri (dengan verifikasi password lama).
  if (!isAdmin) {
    if (body.password !== undefined && body.password !== '') {
      // Batasi percobaan verifikasi password lama agar tidak bisa di-brute force.
      const rl = rateLimit(`pwchange:${user.id}`, 5, 15 * 60 * 1000);
      if (!rl.ok) {
        const res = fail('Terlalu banyak percobaan ubah password. Coba lagi nanti.', 429);
        res.headers.set('Retry-After', String(Math.max(1, Math.ceil(rl.retryAfterMs / 1000))));
        return res;
      }
      if (!body.currentPassword || typeof body.currentPassword !== 'string') {
        return fail('Password lama wajib diisi.', 400);
      }
      const rows = await query<RowDataPacket>('SELECT password_hash FROM hosts WHERE id = ? LIMIT 1', [id]);
      if (!rows.length || !bcrypt.compareSync(body.currentPassword, String(rows[0].password_hash))) {
        return fail('Password lama salah.', 400);
      }
      const newPass = parseNewPassword(body.password);
      if (!newPass) return fail('Password baru minimal 12 karakter dan harus mengandung huruf serta angka.', 400);
      await execute('UPDATE hosts SET password_hash = ?, updated_at = ? WHERE id = ?', [
        bcrypt.hashSync(newPass, 10),
        Date.now(),
        id,
      ]);
      resetRateLimit(`pwchange:${user.id}`);
      await writeAudit({
        actor: user,
        action: 'host.changePassword',
        entityType: 'host',
        entityId: id,
        summary: `Ganti password sendiri (${target.username})`,
      });
      return ok({ host: await loadHostById(id) });
    }

    const name = parseHostName(body.name);
    if (!name) return fail('Nama harus 2-60 karakter.', 400);
    if (name === target.name) return fail('Tidak ada perubahan.', 400);
    const ini = initialsOf(name);
    await execute('UPDATE hosts SET name = ?, initials = ?, updated_at = ? WHERE id = ?', [name, ini, Date.now(), id]);
    await execute('UPDATE sessions SET host_name = ?, host_initials = ? WHERE host_id = ?', [name, ini, id]);
    await writeAudit({
      actor: user,
      action: 'host.updateSelf',
      entityType: 'host',
      entityId: id,
      summary: `Ubah nama sendiri: ${target.name} → ${name}`,
      before: { name: target.name },
      after: { name },
    });
    return ok({ host: await loadHostById(id) });
  }

  const sets: string[] = [];
  const params: unknown[] = [];
  const changed: string[] = [];
  let revoke = false;

  if (body.name !== undefined) {
    const name = parseHostName(body.name);
    if (!name) return fail('Nama harus 2-60 karakter.', 400);
    sets.push('name = ?', 'initials = ?');
    params.push(name, initialsOf(name));
    changed.push('name');
  }
  if (body.username !== undefined) {
    const username = parseUsername(body.username);
    if (!username) return fail('Username 3-32 karakter: huruf, angka, titik, garis bawah, atau strip.', 400);
    const dup = await query<RowDataPacket>('SELECT id FROM hosts WHERE username = ? COLLATE utf8mb4_0900_ai_ci AND id <> ? LIMIT 1', [username, id]);
    if (dup.length) return fail('Username sudah dipakai.', 409);
    sets.push('username = ?');
    params.push(username);
    changed.push('username');
  }
  if (body.email !== undefined) {
    const email = parseEmail(body.email);
    if (!email.ok) return fail('Format email tidak valid.', 400);
    sets.push('email = ?');
    params.push(email.value);
    changed.push('email');
  }
  if (body.password !== undefined && body.password !== '') {
    const password = parseNewPassword(body.password);
    if (!password) return fail('Password minimal 12 karakter dan harus mengandung huruf serta angka.', 400);
    sets.push('password_hash = ?');
    params.push(bcrypt.hashSync(password, 10));
    changed.push('password');
    revoke = true;
  }
  if (body.role !== undefined) {
    const role = parseRole(body.role);
    if (!role) return fail('Role harus host, admin atau owner.', 400);
    if (role !== target.role && (user.role !== 'owner' || target.role === 'owner')) return fail('Perubahan role ini tidak diizinkan.', 403);
    if (role !== target.role) {
      if (target.role === 'admin' && role !== 'admin' && user.role !== 'owner') {
        const others = await query<RowDataPacket>(
          "SELECT COUNT(*) AS c FROM hosts WHERE role = 'admin' AND active = 1 AND archived = 0 AND id <> ?",
          [id],
        );
        if (Number(others[0]?.c || 0) === 0) {
          return fail('Tidak bisa menurunkan admin terakhir. Tambahkan admin lain terlebih dahulu.', 400);
        }
      }
      sets.push('role = ?');
      params.push(role);
      changed.push('role');
      revoke = true;
    }
  }
  if (body.active !== undefined) {
    if (typeof body.active !== 'boolean' && body.active !== 0 && body.active !== 1) return fail('Status aktif tidak valid.', 400);
    const active = body.active === true || body.active === 1;
    if (!active && target.role === 'owner') return fail('Akun Owner tidak dapat dinonaktifkan.', 403);
    sets.push('active = ?');
    params.push(active ? 1 : 0);
    changed.push('active');
    // Cegah admin menonaktifkan akunnya sendiri (PRD 16.2 butir 5).
    if (!active && user.id === id) return fail('Anda tidak bisa menonaktifkan akun sendiri.', 400);
    if (!active) revoke = true;
  }

  if (!sets.length) return fail('Tidak ada perubahan.', 400);
  sets.push('updated_at = ?');
  params.push(Date.now(), id);
  await execute(`UPDATE hosts SET ${sets.join(', ')} WHERE id = ?`, params);
  if (body.name !== undefined) {
    const newName = parseHostName(body.name);
    if (newName) {
      await execute('UPDATE sessions SET host_name = ?, host_initials = ? WHERE host_id = ?', [newName, initialsOf(newName), id]);
    }
  }
  if (revoke) await revokeHostTokens(id);
  const updated = await loadHostById(id);
  await writeAudit({
    actor: user,
    action: 'host.update',
    entityType: 'host',
    entityId: id,
    summary: `Ubah host ${target.name}: ${changed.join(', ')}`,
    before: { name: target.name, username: target.username, email: target.email, active: target.active, role: target.role },
    after: updated
      ? { name: updated.name, username: updated.username, email: updated.email, active: updated.active, role: updated.role }
      : null,
  });
  return ok({ host: updated });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const r = await requireUser();
  if (r.error) return r.error;
  if (r.user.role !== 'admin' && r.user.role !== 'owner') return fail('Akses ditolak.', 403);
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail('ID tidak valid.', 400);
  if (id === r.user.id) return fail('Anda tidak bisa menghapus akun sendiri.', 400);
  const target = await loadHostById(id);
  if (!target) return fail('Host tidak ditemukan.', 404);

  if (target.role === 'owner' || (r.user.role !== 'owner' && target.role !== 'host')) return fail('Akun ini tidak dapat dihapus oleh Anda.', 403);
  const rows = await query<RowDataPacket>('SELECT id FROM sessions WHERE host_id = ? LIMIT 1', [id]);
  if (rows.length) {
    await execute('UPDATE hosts SET archived = 1, active = 0, updated_at = ? WHERE id = ?', [Date.now(), id]);
    await revokeHostTokens(id);
    await writeAudit({
      actor: r.user,
      action: 'host.archive',
      entityType: 'host',
      entityId: id,
      summary: `Arsipkan host ${target.name} (${target.username})`,
      before: { name: target.name, active: target.active, archived: target.archived },
      after: { active: false, archived: true },
    });
    return ok({ archived: true });
  }
  // FK host_targets ON DELETE CASCADE ikut membersihkan target (PRD 16.2 butir 4).
  await execute('DELETE FROM hosts WHERE id = ?', [id]);
  await writeAudit({
    actor: r.user,
    action: 'host.delete',
    entityType: 'host',
    entityId: id,
    summary: `Hapus host ${target.name} (${target.username})`,
    before: { name: target.name, username: target.username, role: target.role },
    after: null,
  });
  return ok({ archived: false });
}
