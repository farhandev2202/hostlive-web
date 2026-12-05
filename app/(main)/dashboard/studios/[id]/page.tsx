import { OperationalDetail } from '@/components/OperationalDetail';

export default async function StudioDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OperationalDetail kind="studio" id={id} />;
}
