import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { COOKIE_NAME, COOKIE_OPTIONS, deleteSessionToken } from '@/lib/auth';
import { ok } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (token) await deleteSessionToken(token);
  const res = ok();
  res.cookies.set(COOKIE_NAME, '', { ...COOKIE_OPTIONS, maxAge: 0 });
  return res;
}
