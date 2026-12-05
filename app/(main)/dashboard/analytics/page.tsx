import Link from 'next/link';
import {SalesAnalytics} from '@/components/SalesAnalytics';
export default function Page(){return <div className="space-y-4"><Link href="/dashboard/periods" className="inline-flex rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-accent">Perbandingan bulanan, kuartal & tahunan</Link><SalesAnalytics/></div>;}
