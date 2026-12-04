import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getCurrentUser } from '@/lib/auth';

/**
 * Penjaga server-side untuk area /host.
 *
 * Admin tetap boleh masuk Area Host (untuk memantau), tapi user yang belum
 * login langsung diarahkan ke /login di sisi server.
 */
export default async function HostAreaLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  return <>{children}</>;
}
