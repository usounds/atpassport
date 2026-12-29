import { NextResponse } from 'next/server';
import { getVerifiedDomainsByDid, getVerifiedDomainFromDb } from '@/lib/security';
import { verifyServiceAuth } from '@/lib/verify-service-auth';
import { NetAtpassportVerifyList } from '@/lexicons/index';
import { isProfileStale, refreshProfile } from '@/lib/atstore-profile';
import { toVerifiedDomainView } from '@/lib/verified-domain-view';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    // 1. JWT validation (Service Auth)
    const did = await verifyServiceAuth(request, 'net.atpassport.verify.list');
    
    if (!did) {
      const response = NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      return response;
    }

    const target = new URL(request.url).searchParams.get('refreshDomain');
    if (target) {
      const domain = await getVerifiedDomainFromDb(target, true);
      if (!domain || domain.verifiedByDid !== did) return NextResponse.json({ success: false }, { status: 404 });
      const updated = await refreshProfile(domain).catch(() => domain);
      return NextResponse.json({ success: true, domains: [toVerifiedDomainView(updated)] });
    }

    // 2. Fetch domains for this specific DID
    const domains = await getVerifiedDomainsByDid(did);

    
    const output: NetAtpassportVerifyList.Output = {
      success: true,
      domains: domains.map(d => ({ ...toVerifiedDomainView(d), ...(isProfileStale(d) ? { externalAppInfoStale: true } : {}) }))
    };
    
    const response = NextResponse.json(output);

    return response;
  } catch (error: unknown) {
    console.error('[xrpc/net.atpassport.verify.list] Error:', error);
    const response = NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
    return response;
  }
}
