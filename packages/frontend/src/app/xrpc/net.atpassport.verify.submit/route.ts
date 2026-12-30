import { verifyDnsTxt } from '@/lib/verification-dns';
import { checkAppInfoSource } from '@/lib/atstore-availability';
import {
  isExternalAppInfoSource,
  isValidAppInfoSourcesInput,
  normalizeAppInfoSources,
} from '@/lib/app-info-source';
import { NextResponse } from 'next/server';
import { verifyServiceAuth } from '@/lib/verify-service-auth';
import { NetAtpassportVerifySubmit } from '@/lexicons/index';
import { getVerifiedDomainFromDb, verifyDomainInDb } from '@/lib/security';
import { refreshProfile } from '@/lib/atstore-profile';
import { resolveIdentity } from '@/lib/atproto-server';
import { isRateLimited } from '@/lib/rate-limit';
import { domainSchema } from '@/lib/schemas';
import { normalizeVerifiedDomainUrl, sanitizePlainText, sanitizeMultilineText, MAX_APP_NAME_LENGTH, MAX_DESCRIPTION_LENGTH } from '@/lib/oauth-client-metadata-fetch';
import { fetchVerificationFile } from '@/lib/verification-fetch';

export const dynamic = 'force-dynamic';
import net from 'node:net';

async function refreshRegisteredExternalAppInfo(domain: string, appInfoSources: readonly string[]): Promise<void> {
  if (!appInfoSources.some(isExternalAppInfoSource)) return;
  try {
    const record = await getVerifiedDomainFromDb(domain, true);
    if (!record) return;
    await refreshProfile(record);
  } catch (error: unknown) {
    console.warn('[xrpc/net.atpassport.verify.submit] Failed to refresh app info after registration:', error);
  }
}

export async function POST(request: Request) {
  try {
    // 1. JWTの取得と検証 (Service Auth)
    const did = await verifyServiceAuth(request, 'net.atpassport.verify.submit');
    
    if (!did) {
      const response = NextResponse.json({ success: false, error: 'unauthorized', message: 'Invalid Service Auth token' }, { status: 401 });
      return response;
    }

    // 2. DIDによるレート制限
    // 1つのDIDにつき、1分間に5リクエストまで許可
    if (await isRateLimited(`xrpc:verify.submit:did:${did}`, 5, 60000)) {
      const response = NextResponse.json({ success: false, error: 'rate_limited', message: 'Too many requests. Please try again later.' }, { status: 429 });
      return response;
    }

    // 3. リクエストボディのパース
    const body: NetAtpassportVerifySubmit.Input = await request.json();
    const domain = body.domain;
    const isPublic = body.isPublic;
    const requestedMethod = body.method;
    if (requestedMethod !== undefined && !['oauth', 'file', 'dns'].includes(requestedMethod)) {
      return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
    }
    if (body.appInfoSources !== undefined && !isValidAppInfoSourcesInput(body.appInfoSources)) {
      return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
    }
    const appInfoSources = normalizeAppInfoSources(body.appInfoSources);

    if (typeof domain !== 'string' || !domain.trim()) {
      const response = NextResponse.json({ success: false, error: 'invalid_request', message: 'Domain is required' }, { status: 400 });
      return response;
    }

    const lowerDomain = domain.toLowerCase().trim();
    
    // 入力バリデーション
    const validation = domainSchema.safeParse(lowerDomain);
    if (!validation.success) {
      return NextResponse.json({ success: false, error: 'invalid_request', message: 'Invalid domain format' }, { status: 400 });
    }

    // Resolve identity to check if it's the user's own handle for OAuth verification
    const identity = !requestedMethod || requestedMethod === 'oauth' ? await resolveIdentity(did) : null;
    const isHandleDomain = Boolean(identity && (identity.handle === lowerDomain || lowerDomain.endsWith('.' + identity.handle)));
    if (requestedMethod === 'oauth' && !isHandleDomain) {
      return NextResponse.json({ success: false, error: 'verification_mismatch' }, { status: 400 });
    }
    const method = requestedMethod === 'dns' ? 'dns' : isHandleDomain ? 'oauth' : 'file';
    let boardingUrl: string | undefined;
    if (body.boardingUrl !== undefined) {
      try {
        if (typeof body.boardingUrl !== 'string') throw new Error('invalid_boarding_url');
        const normalized = normalizeVerifiedDomainUrl(body.boardingUrl, lowerDomain, method, {
          boarding: true, disallowHash: true, allowSubdomain: true,
        });
        if (!normalized) throw new Error('invalid_boarding_url');
        boardingUrl = normalized;
      } catch {
        return NextResponse.json({ success: false, error: 'invalid_boarding_url' }, { status: 400 });
      }
    }
    if ((body.appName !== undefined && typeof body.appName !== 'string') ||
        (body.description !== undefined && typeof body.description !== 'string')) {
      return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
    }
    const registrationMetadata = {
      appInfoSources,
      ...(boardingUrl ? { boardingUrl } : {}),
      ...(isPublic && !appInfoSources.some(isExternalAppInfoSource) ? {
        ...(body.appName ? { appName: sanitizePlainText(body.appName, MAX_APP_NAME_LENGTH) } : {}),
        ...(body.description ? { description: sanitizeMultilineText(body.description, MAX_DESCRIPTION_LENGTH) } : {}),
      } : {}),
    };
    if (method === 'dns') {
      const result = await verifyDnsTxt(lowerDomain, did);
      if (result !== 'verified') return NextResponse.json({ success: false, error: result }, { status: 400 });
      for (const source of appInfoSources.filter(isExternalAppInfoSource)) {
        const { error } = await checkAppInfoSource(source, lowerDomain, 'dns');
        if (error) return NextResponse.json({ success: false, error }, { status: 400 });
      }
      await verifyDomainInDb(lowerDomain, did, isPublic, 'dns', registrationMetadata);
      await refreshRegisteredExternalAppInfo(lowerDomain, appInfoSources);
      return NextResponse.json({ success: true });
    }
    if (method === 'oauth') {
      for (const source of appInfoSources.filter(isExternalAppInfoSource)) {
        const { error } = await checkAppInfoSource(source, lowerDomain, 'oauth');
        if (error) return NextResponse.json({ success: false, error }, { status: 400 });
      }
      await verifyDomainInDb(lowerDomain, did, isPublic, 'oauth', registrationMetadata);
      await refreshRegisteredExternalAppInfo(lowerDomain, appInfoSources);
      const output: NetAtpassportVerifySubmit.Output = { success: true };
      const response = NextResponse.json(output);
      return response;
    }
    
    // 厳格なドメインバリデーション (SSRF対策)
    // - localhost不可
    // - IPアドレス（IPv4/IPv6）不可
    // - TLDを含むドメイン形式であること
    if (net.isIP(lowerDomain)) {
      const response = NextResponse.json({ success: false, error: 'invalid_request', message: 'Invalid domain format. IP addresses are not allowed.' }, { status: 400 });
      return response;
    }

    // Relaxed regex for local testing
    const isDev = process.env.NODE_ENV === 'development';
    const domainRegex = isDev 
      ? /^([a-z0-9.-]+)(:[0-9]+)?$/ 
      : /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,}$/;
    
    if (!domainRegex.test(lowerDomain)) {
      const response = NextResponse.json({ success: false, error: 'invalid_request', message: `Invalid domain format (server): ${lowerDomain}` }, { status: 400 });
      return response;
    }

    // Block localhost in production for security (SSRF prevention)
    if (!isDev && (lowerDomain === 'localhost' || lowerDomain.endsWith('.localhost'))) {
      const response = NextResponse.json({ success: false, error: 'invalid_request', message: 'Localhost is not allowed in production.' }, { status: 400 });
      return response;
    }

    const protocol = (isDev && (lowerDomain.startsWith('localhost') || lowerDomain.includes('127.0.0.1'))) ? 'http' : 'https';
    const url = `${protocol}://${lowerDomain}/.well-known/atpassport`;
    
    try {
      const fetchRes = await fetchVerificationFile(lowerDomain, protocol);

      if (!fetchRes.ok) {
        const res = NextResponse.json({ 
          success: false, 
          error: fetchRes.error === 'private_ip' ? 'invalid_request' : fetchRes.error,
          message: `Could not verify ${url}: ${fetchRes.message}`
        }, { status: 400 });
        return res;
      }

      const content = fetchRes.content;
      const expectedPrefix = 'atpassport-verification:';
      if (!content.includes(expectedPrefix) || !content.includes(did)) {
        const res = NextResponse.json({ 
          success: false, 
          error: 'verification_mismatch',
          message: 'The file content does not match the expected verification string.'
        }, { status: 400 });
        return res;
      }

      // 3. Register verified domain
      for (const source of appInfoSources.filter(isExternalAppInfoSource)) {
        const { error } = await checkAppInfoSource(source, lowerDomain, 'file');
        if (error) return NextResponse.json({ success: false, error }, { status: 400 });
      }
      await verifyDomainInDb(lowerDomain, did, isPublic, 'file', registrationMetadata);
      await refreshRegisteredExternalAppInfo(lowerDomain, appInfoSources);

      const output: NetAtpassportVerifySubmit.Output = { success: true };
      const res = NextResponse.json(output);
      return res;
    } catch (fetchError: unknown) {
      const error = fetchError as Error;
      console.warn('[xrpc/net.atpassport.verify.submit] Fetch failed for %s:', url, error.message);
      const res = NextResponse.json({ 
        success: false, 
        error: "connection_failed",
        message: error.message || 'Connection failed'
      }, { status: 400 });
      return res;
    }
  } catch (error: unknown) {
    console.error('[xrpc/net.atpassport.verify.submit] Error:', error);
    const response = NextResponse.json({ success: false, error: 'internal_error', message: 'Internal server error' }, { status: 500 });
    return response;
  }
}
