import { checkSchemaReadiness } from '@/lib/schema-readiness';
import { ok, fail } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    if ((await checkSchemaReadiness()).length) return fail('Service unavailable.', 503);
    return ok({ status: 'healthy' });
  } catch {
    return fail('Service unavailable.', 503);
  }
}
