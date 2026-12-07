import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import type { RowDataPacket } from 'mysql2/promise';
import { query, execute } from '@/lib/db';
import { createSessionToken, COOKIE_NAME, COOKIE_OPTIONS } from '@/lib/auth';
import { fail, readJson } from '@/lib/http';
import { rateLimit, resetRateLimit } from '@/lib/rate-limit';
import { createChallenge } from '@/lib/login-challenge';
import { writeAudit } from '@/lib/audit';
import { mapHost } from '@/lib/mappers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Hash cadangan agar waktu respons tidak membedakan "user tidak ada" vs "password salah".
const DUMMY_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8U8b1oQYh0Q0j6h4f6z7R1y3M9Wq2e';

const WINDOW_MS = 15 * 60 * 1000; // 15 menit
const MAX_PER_USER = 5; // per username
const MAX_GLOBAL = 100; // total percobaan per jendela (anti brute force massal)
const MAX_PER_IP = 20; // hanya dipakai bila TRUST_PROXY=1
const TRUST_PROXY = process.env.TRUST_PROXY === '1';

/**
 * IP klien. Header X-Forwarded-For hanya dipercaya bila TRUST_PROXY=1 (mis. di
 * belakang nginx). Tanpa proxy, semua request dianggap satu bucket "direct"
 * supaya header yang dipalsukan klien tidak bisa memecah rate limit.
 */
function clientIp(req: Request): string {
  if (!TRUST_PROXY) return 'direct';
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'direct';
}

function tooMany(retryAfterMs: number): NextResponse {
  const res = fail('Terlalu banyak percobaan login. Coba lagi dalam 15 menit.', 429);
  res.headers.set('Retry-After', String(Math.max(1, Math.ceil(retryAfterMs / 1000))));
  return res;
}

export async function POST(req: Request) {
  const body = await readJson(req);
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || !password) return fail('Username dan password wajib diisi.', 400);

  const ip = clientIp(req);
  const userKey = `login:user:${username.toLowerCase()}`;
  const ipKey = `login:ip:${ip}`;

  const perUser = rateLimit(userKey, MAX_PER_USER, WINDOW_MS);
  if (!perUser.ok) return tooMany(perUser.retryAfterMs);
  const perIp = rateLimit(ipKey, MAX_GLOBAL, WINDOW_MS);
  if (!perIp.ok) return tooMany(perIp.retryAfterMs);
  if (TRUST_PROXY) {
    const perAddress = rateLimit(`login:addr:${ip}`, MAX_PER_IP, WINDOW_MS);
    if (!perAddress.ok) return tooMany(perAddress.retryAfterMs);
  }

  const rows = await query<RowDataPacket>(
    'SELECT * FROM hosts WHERE username = ? COLLATE utf8mb4_0900_ai_ci LIMIT 1',
    [username],
  );
  const host = rows[0];
  const hash = host ? host.password_hash : DUMMY_HASH;
  const passOk = bcrypt.compareSync(password, hash);

  if (!host || !passOk) {
    if (host) {
      await writeAudit({
        actor: mapHost(host),
        action: 'auth.login_failed',
        entityType: 'host',
        entityId: host.id,
        summary: `Percobaan login gagal untuk ${host.username}`,
      });
    }
    return fail('Username atau password salah.', 401);
  }
  if (!['host','admin'].includes(host.role)) return fail('Role akun belum dimigrasikan. Hubungi pengelola.', 403);
  if (host.archived || !host.active) return fail('Akun tidak aktif. Hubungi pengelola.', 401);

  resetRateLimit(userKey);

  // 2FA: password benar, tapi sesi belum diberikan sampai kode TOTP diverifikasi.
  if (host.totp_enabled_at) {
    const challenge = await createChallenge(host.id);
    await writeAudit({
      actor: mapHost(host),
      action: 'auth.2fa_challenge',
      entityType: 'host',
      entityId: host.id,
      summary: `Password benar, menunggu kode 2FA (${host.username})`,
    });
    return NextResponse.json({ ok: true, need2fa: true, challenge });
  }

  // Bersihkan token kedaluwarsa secara berkala saat login berhasil
  execute('DELETE FROM auth_sessions WHERE expires_at < ?', [Date.now()]).catch(() => {});

  const { token, expiresAt } = await createSessionToken(host.id);
  await writeAudit({
    actor: mapHost(host),
    action: 'auth.login',
    entityType: 'host',
    entityId: host.id,
    summary: `Login ${host.username}`,
  });

  const res = NextResponse.json({
    ok: true,
    user: { id: host.id, name: host.name, initials: host.initials, role: host.role, username: host.username },
  });
  res.cookies.set(COOKIE_NAME, token, { ...COOKIE_OPTIONS, expires: new Date(expiresAt) });
  return res;
}
