import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { OwnerMonitoring } from '@/components/OwnerMonitoring';
export default async function OwnerPage(){const user=await getCurrentUser();if(!user)redirect('/login');if(user.role!=='owner')redirect('/dashboard');return <OwnerMonitoring/>;}
