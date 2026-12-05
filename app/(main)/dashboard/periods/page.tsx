import Link from 'next/link';
import {BusinessPeriods} from '@/components/BusinessPeriods';
export default function Page(){return <div className="space-y-4"><div className="flex justify-end"><Link href="/dashboard/periods/owner-preview" className="rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-accent">Pratinjau tampilan Owner</Link></div><BusinessPeriods/></div>;}
