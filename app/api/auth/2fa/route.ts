import { NextResponse } from 'next/server';
import { execute, inTransaction } from '@/lib/db';
import { fail, readJson } from '@/lib/http';
import { COOKIE_NAME, COOKIE_OPTIONS } from '@/lib/auth';
import { verifyLoginChallenge } from '@/lib/login-verification';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = await readJson(req);
  const challenge = typeof body.challenge === 'string' ? body.challenge : '';
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  if (!/^[0-9a-f]{48}$/.test(challenge) || !code || code.length > 64) {
    return fail('Kode atau challenge verifikasi tidak valid.', 400);
  }

  try {
    const result = await inTransaction((connection) => verifyLoginChallenge(connection, challenge, code));
    if (!result.ok) return fail(result.message, result.status);

    execute('DELETE FROM auth_sessions WHERE expires_at < ?', [Date.now()]).catch(() => {});
    const { id, name, initials, role, username } = result.user;
    const { token, expiresAt } = result.session;
    const res = NextResponse.json({ ok: true, user: { id, name, initials, role, username } });
    res.cookies.set(COOKIE_NAME, token, { ...COOKIE_OPTIONS, expires: new Date(expiresAt) });
    return res;
  } catch (error) {
    console.error('2FA login failed:', error instanceof Error ? error.name : 'unknown');
    return fail('Verifikasi tidak dapat diproses. Coba lagi.', 500);
  }
}
