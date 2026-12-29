import { NextResponse } from 'next/server';
import { checkAtStore } from '@/lib/atstore-availability';
import { getClientIp, isRateLimited } from '@/lib/rate-limit';
import { domainSchema } from '@/lib/schemas';

export async function POST(request: Request) {
  if (await isRateLimited('atstore-availability:' + getClientIp(request.headers), 10, 60_000)) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const domain = typeof body?.domain === 'string' ? body.domain.trim().toLowerCase() : '';
  if (domain.length > 253 || !domainSchema.safeParse(domain).success || !['file', 'oauth'].includes(body.method)) {
    return NextResponse.json({ error: 'invalid_domain_format' }, { status: 400 });
  }
  // Before verification only query the public directory, never the submitted host.
  const error = await checkAtStore(domain, body.method);
  return NextResponse.json({ found: !error, error }, { status: error === 'atstore_lookup_failed' ? 503 : 200 });
}
