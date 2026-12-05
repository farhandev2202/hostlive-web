import { requireUser,requireAdmin,fail } from '@/lib/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){const a=await requireUser();if(a.error)return a.error;return fail('Jadwal terpisah tidak digunakan lagi. Atur jam kerja melalui Studio.',410);}
export async function POST(){const a=await requireAdmin();if(a.error)return a.error;return fail('Jadwal terpisah tidak digunakan lagi. Atur jam kerja melalui Studio.',410);}
