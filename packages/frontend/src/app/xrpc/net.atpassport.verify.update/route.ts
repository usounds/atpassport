import { checkAppInfoSource } from '@/lib/atstore-availability';
import {
  getExternalAppInfoSources,
  isExternalAppInfoSource,
  isValidAppInfoSourcesInput,
  normalizeAppInfoSources,
  sameAppInfoSources,
} from '@/lib/app-info-source';
import { NextResponse } from 'next/server';
import { verifyServiceAuth } from '@/lib/verify-service-auth';
import {
  DomainUpdateConflictError,
  getVerifiedDomainFromDb,
  updateVerifiedDomainInDb,
  type VerifiedDomainMetadata,
} from '@/lib/security';
import { NetAtpassportVerifyUpdate } from '@/lexicons/index';
import { isRateLimited } from '@/lib/rate-limit';
import { domainSchema } from '@/lib/schemas';
import { isAtStoreCategorySlug } from '@/lib/atstore-category-types';
import { toVerifiedDomainView } from '@/lib/verified-domain-view';
import {
  BOARDING_MODES,
  DOMAIN_CATEGORIES,
  fetchAndValidateOAuthClientMetadata,
  MAX_DESCRIPTION_LENGTH,
  normalizeVerifiedDomainUrl,
  sanitizeMultilineText,
  type BoardingMode,
  type DomainCategory,
} from '@/lib/oauth-client-metadata-fetch';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    // 1. JWT validation (Service Auth)
    const did = await verifyServiceAuth(request, 'net.atpassport.verify.update');

    if (!did) {
      const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'Unauthorized: Invalid Service Auth token' };
      return NextResponse.json(output, { status: 401 });
    }

    // 2. Rate limiting by DID
    if (await isRateLimited(`xrpc:verify.update:did:${did}`, 10, 60000)) {
      const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'Too many requests. Please try again later.' };
      return NextResponse.json(output, { status: 429 });
    }

    // 3. Parse input
    const body: NetAtpassportVerifyUpdate.Input = await request.json();
    const domain = body.domain;
    const isPublic = body.isPublic;
    if (body.appInfoSources !== undefined && !isValidAppInfoSourcesInput(body.appInfoSources)) {
      return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
    }
    if (isPublic !== undefined && typeof isPublic !== 'boolean') {
      return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
    }

    if (!domain) {
      const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'Missing domain to update' };
      return NextResponse.json(output, { status: 400 });
    }

    const lowerDomain = domain.toLowerCase().trim();
    const validation = domainSchema.safeParse(lowerDomain);
    if (!validation.success) {
      const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'Invalid domain format' };
      return NextResponse.json(output, { status: 400 });
    }

    // 4. Check ownership in DB
    const existing = await getVerifiedDomainFromDb(lowerDomain, true);
    if (!existing || existing.verifiedByDid !== did) {
      const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'Unauthorized or domain not found' };
      return NextResponse.json(output, { status: 403 });
    }

    const method = existing.method || 'oauth';

    // 5. Build partial metadata patch: omitted fields stay undefined and are untouched by UpdateItem.
    const metadata: VerifiedDomainMetadata = {};
    if (body.appInfoSources !== undefined) {
      const currentExternal = getExternalAppInfoSources(existing);
      const nextSources = normalizeAppInfoSources(body.appInfoSources);
      const nextExternal = nextSources.filter(isExternalAppInfoSource);
      for (const source of nextExternal) {
        if (!currentExternal.includes(source)) {
          const error = await checkAppInfoSource(source, lowerDomain, method);
          if (error) return NextResponse.json({ success: false, error }, { status: 400 });
        }
      }
      metadata.appInfoSources = nextSources;
      metadata.atstoreProfileCheckedAt = null;
      metadata.atstoreCategoriesCheckedAt = null;
      if (nextExternal.length === 0) {
        // Keep the last visible values as editable local data.
        if (existing.atstoreCategorySlugs?.length) metadata.categorySlugs = existing.atstoreCategorySlugs;
        metadata.atstoreCategorySlugs = null;
        metadata.atstoreDescription = null;
        metadata.atstoreFullDescription = null;
        metadata.atstoreIconUrl = null;
        metadata.atstoreLocalized = null;
        metadata.atstoreOAuthClientId = null;
      } else if (!sameAppInfoSources(currentExternal, nextExternal)) {
        metadata.atstoreCategorySlugs = null;
        metadata.atstoreDescription = null;
        metadata.atstoreFullDescription = null;
        metadata.atstoreIconUrl = null;
        metadata.atstoreLocalized = null;
        metadata.atstoreOAuthClientId = null;
        if (existing.description && existing.description === existing.atstoreDescription) {
          metadata.description = null;
        }
        if (
          !nextExternal.includes('atstore') &&
          existing.oauthClientId &&
          existing.oauthClientId === existing.atstoreOAuthClientId
        ) {
          metadata.oauthClientId = null;
          metadata.appName = null;
          metadata.appUrl = null;
          metadata.metadataSyncedAt = null;
        }
      }
    }

    const clearingOAuthClientId =
      body.oauthClientId === null || (typeof body.oauthClientId === 'string' && body.oauthClientId.trim() === '');
    const requestedOAuthClientId =
      typeof body.oauthClientId === 'string' && body.oauthClientId.trim() !== ''
        ? body.oauthClientId.trim()
        : null;
    const shouldSyncOAuth =
      requestedOAuthClientId !== null || (body.syncMetadata === true && Boolean(existing.oauthClientId) && !clearingOAuthClientId);

    if (clearingOAuthClientId) {
      metadata.oauthClientId = null;
      metadata.appName = null;
      metadata.appUrl = null;
      metadata.metadataSyncedAt = null;
    } else if (shouldSyncOAuth) {
      const targetClientId = requestedOAuthClientId ?? existing.oauthClientId!;
      const syncResult = await fetchAndValidateOAuthClientMetadata(targetClientId, lowerDomain, method);
      if (!syncResult.ok) {
        const output: NetAtpassportVerifyUpdate.Output = { success: false, error: syncResult.error };
        return NextResponse.json(output, { status: 400 });
      }
      metadata.oauthClientId = syncResult.metadata.oauthClientId;
      metadata.appName = syncResult.metadata.appName;
      metadata.appUrl = syncResult.metadata.appUrl;
      metadata.privacyPolicyUrl = syncResult.metadata.privacyPolicyUrl;
      metadata.termsOfServiceUrl = syncResult.metadata.termsOfServiceUrl;
      metadata.metadataSyncedAt = syncResult.metadata.metadataSyncedAt;
    }

    // Policy URLs are read-only while synced with oauthClientId (unless cleared)
    const oauthManaged = (Boolean(existing.oauthClientId) || Boolean(requestedOAuthClientId)) && !clearingOAuthClientId;
    if (!oauthManaged) {
      try {
        const normalizedPrivacyPolicyUrl = normalizeVerifiedDomainUrl(body.privacyPolicyUrl, lowerDomain, method);
        const normalizedTermsOfServiceUrl = normalizeVerifiedDomainUrl(body.termsOfServiceUrl, lowerDomain, method);
        if (normalizedPrivacyPolicyUrl !== undefined) {
          metadata.privacyPolicyUrl = normalizedPrivacyPolicyUrl;
        }
        if (normalizedTermsOfServiceUrl !== undefined) {
          metadata.termsOfServiceUrl = normalizedTermsOfServiceUrl;
        }
      } catch {
        const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'invalid_policy_url' };
        return NextResponse.json(output, { status: 400 });
      }
    }

    // 6. Optional Directory / Boarding fields
    if (body.description !== undefined) {
      if (body.description === null) {
        metadata.description = null;
      } else {
        const sanitized = sanitizeMultilineText(body.description, MAX_DESCRIPTION_LENGTH);
        metadata.description = sanitized || null;
      }
    }

    if (body.category !== undefined) {
      if (body.category === null || body.category.trim() === '') {
        metadata.category = null;
      } else {
        const cat = body.category.trim().toLowerCase();
        if (!DOMAIN_CATEGORIES.includes(cat as DomainCategory)) {
          const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'invalid_category' };
          return NextResponse.json(output, { status: 400 });
        }
        metadata.category = cat as DomainCategory;
      }
    }

    if (body.categorySlugs !== undefined) {
      if (body.categorySlugs !== null && (!Array.isArray(body.categorySlugs) || body.categorySlugs.length > 20 || !body.categorySlugs.every(isAtStoreCategorySlug))) {
        return NextResponse.json({ success: false, error: 'invalid_category' }, { status: 400 });
      }
      metadata.categorySlugs = body.categorySlugs === null ? [] : [...new Set(body.categorySlugs)];
      metadata.category = null;
    }

    if (body.boardingUrl !== undefined) {
      try {
        const normalizedBoardingUrl = normalizeVerifiedDomainUrl(body.boardingUrl, lowerDomain, method, {
          disallowHash: true,
        });
        if (normalizedBoardingUrl !== undefined) {
          metadata.boardingUrl = normalizedBoardingUrl;
          // Clearing boardingUrl disables the boarding gate; also clear boardingMode unless explicitly set.
          if (normalizedBoardingUrl === null && body.boardingMode === undefined) {
            metadata.boardingMode = null;
          }
        }
      } catch {
        const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'invalid_boarding_url' };
        return NextResponse.json(output, { status: 400 });
      }
    }

    if (body.boardingMode !== undefined) {
      if (body.boardingMode === null || body.boardingMode.trim() === '') {
        metadata.boardingMode = null;
      } else {
        const mode = body.boardingMode.trim().toLowerCase();
        if (!BOARDING_MODES.includes(mode as BoardingMode)) {
          const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'invalid_boarding_mode' };
          return NextResponse.json(output, { status: 400 });
        }
        const effectiveBoardingUrl = metadata.boardingUrl === undefined ? existing.boardingUrl : metadata.boardingUrl;
        if (!effectiveBoardingUrl) {
          return NextResponse.json({ success: false, error: 'invalid_boarding_url' }, { status: 400 });
        }
        metadata.boardingMode = mode as BoardingMode;
      }
    }

    try {
      const updated = await updateVerifiedDomainInDb(lowerDomain, did, isPublic, metadata, existing.verifiedAt);
      const output: NetAtpassportVerifyUpdate.Output = { success: true, updatedDomain: toVerifiedDomainView(updated) };
      return NextResponse.json(output);
    } catch (error) {
      if (error instanceof DomainUpdateConflictError) {
        const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'conflict' };
        return NextResponse.json(output, { status: 409 });
      }
      throw error;
    }

  } catch (error: unknown) {
    console.error('[xrpc/net.atpassport.verify.update] Error:', error);
    const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'Internal server error' };
    return NextResponse.json(output, { status: 500 });
  }
}
