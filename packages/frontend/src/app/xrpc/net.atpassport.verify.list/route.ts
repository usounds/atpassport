import { NextResponse } from 'next/server';
import { getVerifiedDomainsByDid } from '@/lib/security';
import { verifyServiceAuth } from '@/lib/verify-service-auth';
import { NetAtpassportVerifyList } from '@/lexicons/index';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    // 1. JWT validation (Service Auth)
    const did = await verifyServiceAuth(request, 'net.atpassport.verify.list');
    
    if (!did) {
      const response = NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      return response;
    }

    // 2. Fetch domains for this specific DID
    const domains = await getVerifiedDomainsByDid(did);
    
    const output: NetAtpassportVerifyList.Output = {
      success: true,
      domains: domains.map(d => ({
        domain: d.domain as NetAtpassportVerifyList.Domain['domain'],
        status: d.status as NetAtpassportVerifyList.Domain['status'],
        verifiedAt: d.verifiedAt,
        isPublic: d.isPublic === 'true',
        method: d.method as NetAtpassportVerifyList.Domain['method'],
        ...(d.privacyPolicyUrl
          ? { privacyPolicyUrl: d.privacyPolicyUrl as NetAtpassportVerifyList.Domain['privacyPolicyUrl'] }
          : {}),
        ...(d.termsOfServiceUrl
          ? { termsOfServiceUrl: d.termsOfServiceUrl as NetAtpassportVerifyList.Domain['termsOfServiceUrl'] }
          : {}),
        ...(d.oauthClientId
          ? { oauthClientId: d.oauthClientId as NetAtpassportVerifyList.Domain['oauthClientId'] }
          : {}),
        ...(d.appName ? { appName: d.appName } : {}),
        ...(d.appUrl ? { appUrl: d.appUrl as NetAtpassportVerifyList.Domain['appUrl'] } : {}),
        ...(d.description ? { description: d.description } : {}),
        ...(d.category
          ? { category: d.category as NetAtpassportVerifyList.Domain['category'] }
          : {}),
        ...(d.boardingUrl
          ? { boardingUrl: d.boardingUrl as NetAtpassportVerifyList.Domain['boardingUrl'] }
          : {}),
        ...(d.boardingMode
          ? { boardingMode: d.boardingMode as NetAtpassportVerifyList.Domain['boardingMode'] }
          : {}),
        ...(d.metadataSyncedAt
          ? { metadataSyncedAt: d.metadataSyncedAt as NetAtpassportVerifyList.Domain['metadataSyncedAt'] }
          : {}),
      }))
    };
    
    const response = NextResponse.json(output);

    return response;
  } catch (error: unknown) {
    console.error('[xrpc/net.atpassport.verify.list] Error:', error);
    const response = NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
    return response;
  }
}
