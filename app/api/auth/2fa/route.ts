import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2/promise';
import { query, execute } from '@/lib/db';
import { fail, readJson } from '@/lib/http';
import { createSessionToken, COOKIE_NAME, COOKIE_OPTIONS } from '@/lib/auth';
import { consumeChallenge, getChallenge, registerAttempt } from '@/lib/login-challenge';
import { hashRecoveryCode, verifyTotp } from '@/lib/totp';
import { writeAudit } from '@/lib/audit';
import { mapHost } from '@/lib/mappers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function parseRecoveryList(raw: unknown): string[] {
  try {
    const parsed = JSON.parse(String(raw ?? '[]'));
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Verifikasi langkah kedua 2FA (TOTP atau kode pemulihan). */
export async function POST(req: Request) {
  const body = await readJson(req);
  const challengeId = typeof body.challenge === 'string' ? body.challenge : '';
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  if (!challengeId || !code) return fail('Kode verifikasi wajib diisi.', 400);

  const challenge = await getChallenge(challengeId);
  if (!challenge) return fail('Sesi verifikasi kedaluwarsa. Silakan login ulang.', 401);
  if (!(await registerAttempt(challengeId))) {
    return fail('Terlalu banyak percobaan kode. Silakan login ulang.', 429);
  }

  const rows = await query<RowDataPacket>(
    'SELECT * FROM hosts WHERE id = ? AND archived = 0 LIMIT 1',
    [challenge.hostId],
  );
  const host = rows[0];
  if (!host || !host.active || !['host','admin'].includes(host.role) || !host.totp_enabled_at || !host.totp_secret) {
    await consumeChallenge(challengeId);
    return fail('Akun tidak valid.', 401);
  }

  let usedRecovery = false;
  if (!verifyTotp(String(host.totp_secret), code)) {
    const list = parseRecoveryList(host.totp_recovery_json);
    const hash = hashRecoveryCode(code);
    if (!list.includes(hash)) return fail('Kode verifikasi salah.', 401);
    usedRecovery = true;
    const remaining = list.filter((h) => h !== hash);
    await execute('UPDATE hosts SET totp_recovery_json = ?, updated_at = ? WHERE id = ?', [
      JSON.stringify(remaining),
      Date.now(),
      host.id,
    ]);
  }

  await consumeChallenge(challengeId);

  execute('DELETE FROM auth_sessions WHERE expires_at < ?', [Date.now()]).catch(() => {});
  const { token, expiresAt } = await createSessionToken(host.id);
  await writeAudit({
    actor: mapHost(host),
    action: 'auth.login',
    entityType: 'host',
    entityId: host.id,
    summary: `Login ${host.username}${usedRecovery ? ' (kode pemulihan)' : ' (2FA)'}`,
  });

  const res = NextResponse.json({
    ok: true,
    user: { id: host.id, name: host.name, initials: host.initials, role: host.role, username: host.username },
  });
  res.cookies.set(COOKIE_NAME, token, { ...COOKIE_OPTIONS, expires: new Date(expiresAt) });
  return res;
}
