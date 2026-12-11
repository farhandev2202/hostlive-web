import type { RowDataPacket } from 'mysql2/promise';
import { inTransaction } from '@/lib/db';
import { fail, ok, requireAdmin } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';
import { generateTotpSecret, otpauthUri } from '@/lib/totp';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Mulai pendaftaran 2FA: buat secret baru (belum aktif sampai dikonfirmasi). */
export async function POST() {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const user = r.user;

  const rl = rateLimit(`2fa:setup:${user.id}`, 10, 15 * 60 * 1000);
  if (!rl.ok) return fail('Terlalu sering. Coba lagi nanti.', 429);

  return inTransaction(async (connection) => {
    const [rows] = await connection.execute<RowDataPacket[]>('SELECT totp_enabled_at FROM hosts WHERE id = ? FOR UPDATE', [user.id]);
    if (!rows.length) return fail('Akun tidak ditemukan.', 404);
    if (rows[0].totp_enabled_at) return fail('2FA sudah aktif. Matikan dulu untuk mendaftar ulang.', 409);

    const secret = generateTotpSecret();
    await connection.execute(
      'UPDATE hosts SET totp_secret = ?, totp_enabled_at = NULL, totp_recovery_json = NULL, updated_at = ? WHERE id = ?',
      [secret, Date.now(), user.id],
    );
    await writeAudit({
      actor: user,
      action: 'auth.2fa_setup',
      entityType: 'host',
      entityId: user.id,
      summary: `Mulai pendaftaran 2FA (${user.username})`,
    }, connection);

    return ok({ secret, uri: otpauthUri(user.username ?? user.name, secret) });
  });
}
