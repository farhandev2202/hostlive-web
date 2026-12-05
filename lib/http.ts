import { NextResponse } from 'next/server';
import type { Host } from './types';
import { getCurrentUser } from './auth';

export const ok = (data: Record<string, unknown> = {}) => NextResponse.json({ ok: true, ...data });
export const fail = (err: string, status = 400) => NextResponse.json({ ok: false, err }, { status });

export type AuthResult = { user: Host; error?: never } | { user?: never; error: NextResponse };

/** Wajib login (401 bila tidak). */
export async function requireUser(): Promise<AuthResult> {
  const user = await getCurrentUser();
  if (!user) return { error: fail('Belum login.', 401) };
  return { user };
}

/** Wajib admin (403 bila bukan). */
export async function requireAdmin(): Promise<AuthResult> {
  const r = await requireUser();
  if (r.error) return r;
  if ((r.user.role !== 'admin' && r.user.role !== 'owner')) return { error: fail('Akses ditolak.', 403) };
  return r;
}

/** Baca JSON body dengan aman. */
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
