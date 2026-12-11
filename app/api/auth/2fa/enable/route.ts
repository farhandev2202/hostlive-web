import type { RowDataPacket } from 'mysql2/promise';
import { inTransaction } from '@/lib/db';
import { fail, ok, readJson, requireAdmin } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';
import { generateRecoveryCodes, hashRecoveryCode, verifyTotp } from '@/lib/totp';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Konfirmasi kode dari authenticator → 2FA aktif + kode pemulihan sekali tampil. */
export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const user = r.user;

  const rl = rateLimit(`2fa:enable:${user.id}`, 10, 15 * 60 * 1000);
  if (!rl.ok) return fail('Terlalu banyak percobaan. Coba lagi nanti.', 429);

  const body = await readJson(req);
  const code = typeof body.code === 'string' ? body.code : '';
  if (!/^\d{6}$/.test(code.trim())) return fail('Kode 6 digit wajib diisi.', 400);

  return inTransaction(async (connection) => {
    const [rows] = await connection.execute<RowDataPacket[]>(
      'SELECT totp_secret, totp_enabled_at FROM hosts WHERE id = ? FOR UPDATE',
      [user.id],
    );
    const row = rows[0];
    if (!row) return fail('Akun tidak ditemukan.', 404);
    if (row.totp_enabled_at) return fail('2FA sudah aktif.', 409);
    if (!row.totp_secret) return fail('Belum ada proses pendaftaran. Mulai dari awal.', 400);

    if (!verifyTotp(String(row.totp_secret), code.trim())) return fail('Kode salah. Pastikan waktu perangkat akurat.', 400);

    const recoveryCodes = generateRecoveryCodes();
    const hashes = recoveryCodes.map(hashRecoveryCode);
    await connection.execute(
      'UPDATE hosts SET totp_enabled_at = ?, totp_recovery_json = ?, updated_at = ? WHERE id = ?',
      [Date.now(), JSON.stringify(hashes), Date.now(), user.id],
    );
    await writeAudit({
      actor: user,
      action: 'auth.2fa_enabled',
      entityType: 'host',
      entityId: user.id,
      summary: `2FA diaktifkan (${user.username})`,
    }, connection);

    return ok({ recoveryCodes, recoveryRemaining: recoveryCodes.length });
  });
}
