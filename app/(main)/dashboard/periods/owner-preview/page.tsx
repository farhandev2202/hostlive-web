import Link from 'next/link';
import {OwnerMonitoring} from '@/components/OwnerMonitoring';
export default function Page(){return <div className="space-y-4"><Link href="/dashboard/periods" className="text-sm underline">Kembali ke Perbandingan Periode</Link><OwnerMonitoring preview/></div>;}
