import { OperationalDetail } from '@/components/OperationalDetail';

export default async function HostDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OperationalDetail kind="host" id={id} />;
}
