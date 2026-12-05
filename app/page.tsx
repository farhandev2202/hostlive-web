import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';

export default async function HomePage() {
  const user = await getCurrentUser();
  redirect(user ? (user.role === 'owner' ? '/dashboard/owner' : user.role === 'admin' ? '/dashboard' : '/host') : '/login');
}
