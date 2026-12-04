import { requireUser, ok } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const r = await requireUser();
  if (r.error) return r.error;
  const u = r.user;
  return ok({ user: { id: u.id, name: u.name, initials: u.initials, role: u.role, username: u.username } });
}
