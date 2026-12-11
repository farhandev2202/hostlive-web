import type { RowDataPacket } from 'mysql2/promise';
import { inTransaction } from '@/lib/db';
import { fail, ok, readJson, requireAdmin } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';
import { hashRecoveryCode, recoveryHashes, verifyTotp } from '@/lib/totp';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Matikan 2FA. Wajib menyertakan kode TOTP atau salah satu kode pemulihan. */
export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const user = r.user;

  const rl = rateLimit(`2fa:disable:${user.id}`, 5, 15 * 60 * 1000);
  if (!rl.ok) return fail('Terlalu banyak percobaan. Coba lagi nanti.', 429);

  const body = await readJson(req);
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  if (!code) return fail('Kode verifikasi wajib diisi.', 400);

  return inTransaction(async (connection) => {
    const [rows] = await connection.execute<RowDataPacket[]>(
      'SELECT totp_secret, totp_enabled_at, totp_recovery_json FROM hosts WHERE id = ? FOR UPDATE',
      [user.id],
    );
    const row = rows[0];
    if (!row?.totp_enabled_at || !row.totp_secret) return fail('2FA belum aktif.', 400);

    const valid = verifyTotp(String(row.totp_secret), code) ||
      recoveryHashes(row.totp_recovery_json).includes(hashRecoveryCode(code));
    if (!valid) return fail('Kode salah.', 400);

    await connection.execute(
      'UPDATE hosts SET totp_secret = NULL, totp_enabled_at = NULL, totp_recovery_json = NULL, updated_at = ? WHERE id = ?',
      [Date.now(), user.id],
    );
    await connection.execute('DELETE FROM login_challenges WHERE host_id = ?', [user.id]);
    await writeAudit({
      actor: user,
      action: 'auth.2fa_disabled',
      entityType: 'host',
      entityId: user.id,
      summary: `2FA dimatikan (${user.username})`,
    }, connection);

    return ok({ disabled: true });
  });
}
