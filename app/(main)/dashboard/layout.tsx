import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getCurrentUser } from '@/lib/auth';

/**
 * Penjaga server-side untuk seluruh area /dashboard.
 *
 * Sebelumnya proteksi role hanya ada di client (AuthProvider), sehingga host
 * masih bisa membuka /dashboard/* dan UI admin sempat ter-render sebelum
 * di-redirect (~68ms flash). Guard di layout server ini berjalan sebelum HTML
 * dikirim, jadi host langsung dialihkan ke /host tanpa sempat melihat UI admin.
 */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if ((user.role !== 'admin' && user.role !== 'owner')) redirect('/host');

  return <>{children}</>;
}
