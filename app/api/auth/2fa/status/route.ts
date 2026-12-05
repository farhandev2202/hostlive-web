import type { RowDataPacket } from 'mysql2/promise';
import { query } from '@/lib/db';
import { ok, requireUser, fail } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Status 2FA untuk halaman Keamanan. */
export async function GET() {
  const r = await requireUser();
  if (r.error) return r.error;
  if ((r.user.role !== 'admin' && r.user.role !== 'owner')) return fail('Akses ditolak.', 403);

  const rows = await query<RowDataPacket>(
    'SELECT totp_secret, totp_enabled_at, totp_recovery_json FROM hosts WHERE id = ? LIMIT 1',
    [r.user.id],
  );
  const row = rows[0];
  let recoveryRemaining = 0;
  try {
    const parsed = JSON.parse(String(row?.totp_recovery_json ?? '[]'));
    if (Array.isArray(parsed)) recoveryRemaining = parsed.length;
  } catch {
    recoveryRemaining = 0;
  }

  return ok({
    enabled: !!row?.totp_enabled_at,
    pending: !row?.totp_enabled_at && !!row?.totp_secret,
    recoveryRemaining,
  });
}
