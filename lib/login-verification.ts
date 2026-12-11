import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { createSessionToken } from './auth';
import { writeAudit } from './audit';
import { MAX_ATTEMPTS } from './login-challenge';
import { mapHost } from './mappers';
import { hashRecoveryCode, recoveryHashes, verifyTotp } from './totp';

export async function verifyLoginChallenge(connection: PoolConnection, id: string, code: string) {
  const invalid = { ok: false, status: 401, message: 'Sesi verifikasi kedaluwarsa. Silakan login ulang.' } as const;
  const [owners] = await connection.execute<RowDataPacket[]>(
    'SELECT host_id FROM login_challenges WHERE id = ? AND expires_at > ?',
    [id, Date.now()],
  );
  if (!owners.length) return invalid;

  // Serialize all challenges for this account before reading its recovery codes.
  const [hosts] = await connection.execute<RowDataPacket[]>(
    'SELECT * FROM hosts WHERE id = ? FOR UPDATE',
    [owners[0].host_id],
  );
  const [challenges] = await connection.execute<RowDataPacket[]>(
    'SELECT attempts FROM login_challenges WHERE id = ? AND host_id = ? AND expires_at > ? FOR UPDATE',
    [id, owners[0].host_id, Date.now()],
  );
  if (!challenges.length) return invalid;

  const host = hosts[0];
  if (!host || !host.active || host.archived || !['host', 'admin'].includes(host.role) ||
      !host.totp_enabled_at || !host.totp_secret) {
    await connection.execute('DELETE FROM login_challenges WHERE id = ?', [id]);
    return { ok: false, status: 401, message: 'Akun tidak valid.' } as const;
  }
  if (Number(challenges[0].attempts) >= MAX_ATTEMPTS) {
    await connection.execute('DELETE FROM login_challenges WHERE id = ?', [id]);
    return { ok: false, status: 429, message: 'Terlalu banyak percobaan kode. Silakan login ulang.' } as const;
  }

  const usedRecovery = !verifyTotp(String(host.totp_secret), code);
  if (usedRecovery) {
    const hashes = recoveryHashes(host.totp_recovery_json);
    const hash = hashRecoveryCode(code);
    if (!hashes.includes(hash)) {
      await connection.execute('UPDATE login_challenges SET attempts = attempts + 1 WHERE id = ?', [id]);
      return { ok: false, status: 401, message: 'Kode verifikasi salah.' } as const;
    }
    await connection.execute('UPDATE hosts SET totp_recovery_json = ?, updated_at = ? WHERE id = ?', [
      JSON.stringify(hashes.filter((value) => value !== hash)), Date.now(), host.id,
    ]);
  }

  await connection.execute('DELETE FROM login_challenges WHERE id = ?', [id]);
  const session = await createSessionToken(host.id, connection);
  const user = mapHost(host);
  await writeAudit({
    actor: user,
    action: 'auth.login',
    entityType: 'host',
    entityId: host.id,
    summary: `Login ${host.username}${usedRecovery ? ' (kode pemulihan)' : ' (2FA)'}`,
  }, connection);
  return { ok: true, session, user } as const;
}
