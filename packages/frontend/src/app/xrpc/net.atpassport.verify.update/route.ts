import { checkAppInfoSource } from '@/lib/atstore-availability';
import {
  getExternalAppInfoSources,
  isExternalAppInfoSource,
  isValidAppInfoSourcesInput,
  normalizeAppInfoSources,
} from '@/lib/app-info-source';
import { NextResponse } from 'next/server';
import { verifyServiceAuth } from '@/lib/verify-service-auth';
import {
  DomainUpdateConflictError,
  getVerifiedDomainFromDb,
  updateVerifiedDomainInDb,
  type VerifiedDomain,
  type VerifiedDomainMetadata,
} from '@/lib/security';
import { NetAtpassportVerifyUpdate } from '@/lexicons/index';
import { isRateLimited } from '@/lib/rate-limit';
import { domainSchema } from '@/lib/schemas';
import { isAtStoreCategorySlug } from '@/lib/atstore-category-types';
import { resolveDomainDisplay } from '@/lib/domain-display';
import { toVerifiedDomainView } from '@/lib/verified-domain-view';
import {
  DOMAIN_CATEGORIES,
  fetchAndValidateOAuthClientMetadata,
  MAX_APP_NAME_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  normalizeVerifiedDomainUrl,
  sanitizeMultilineText,
  sanitizePlainText,
  type DomainCategory,
  type SyncedOAuthClientMetadata,
} from '@/lib/oauth-client-metadata-fetch';

export const dynamic = 'force-dynamic';

function applyMetadataPatch(base: VerifiedDomain, patch: VerifiedDomainMetadata): VerifiedDomain {
  const merged: VerifiedDomain = { ...base };
  const record = merged as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (value === null) {
      delete record[key];
    } else {
      record[key] = value;
    }
  }
  return merged;
}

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
    if (body.dryRun !== undefined && typeof body.dryRun !== 'boolean') {
      return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
    }
    if (
      body.expectedOAuthClientId !== undefined &&
      (typeof body.expectedOAuthClientId !== 'string' || body.expectedOAuthClientId.trim() === '')
    ) {
      return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
    }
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
    const requestedOAuthClientId =
      typeof body.oauthClientId === 'string' && body.oauthClientId.trim() !== ''
        ? body.oauthClientId.trim()
        : null;

    // Dry-run preview: fetch and validate OAuth metadata without writing to the DB
    // or running any update/policy validation.
    if (body.dryRun === true) {
      if (!requestedOAuthClientId) {
        const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'invalid_request' };
        return NextResponse.json(output, { status: 400 });
      }
      const preview = await fetchAndValidateOAuthClientMetadata(requestedOAuthClientId, lowerDomain, method);
      if (!preview.ok) {
        const output: NetAtpassportVerifyUpdate.Output = { success: false, error: preview.error };
        return NextResponse.json(output, { status: 400 });
      }
      const output: NetAtpassportVerifyUpdate.Output = {
        success: true,
        oauthMetadata: {
          oauthClientId: preview.metadata.oauthClientId as NetAtpassportVerifyUpdate.OauthMetadata['oauthClientId'],
          appName: preview.metadata.appName,
          appUrl: preview.metadata.appUrl as NetAtpassportVerifyUpdate.OauthMetadata['appUrl'],
          privacyPolicyUrl: preview.metadata.privacyPolicyUrl as NetAtpassportVerifyUpdate.OauthMetadata['privacyPolicyUrl'],
          termsOfServiceUrl: preview.metadata.termsOfServiceUrl as NetAtpassportVerifyUpdate.OauthMetadata['termsOfServiceUrl'],
        },
      };
      return NextResponse.json(output);
    }

    // Guard against syncing a different OAuth client than the one previewed.
    if (body.expectedOAuthClientId !== undefined) {
      const expectedOAuthClientId = body.expectedOAuthClientId.trim();
      if (expectedOAuthClientId !== (existing.oauthClientId ?? '')) {
        const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'conflict' };
        return NextResponse.json(output, { status: 409 });
      }
    }

    // 5. Build partial metadata patch: omitted fields stay undefined and are untouched by UpdateItem.
    const metadata: VerifiedDomainMetadata = {};
    if (body.appInfoSources !== undefined) {
      const currentExternal = getExternalAppInfoSources(existing);
      const nextSources = normalizeAppInfoSources(body.appInfoSources);
      const nextExternal = nextSources.filter(isExternalAppInfoSource);
      for (const source of nextExternal) {
        if (!currentExternal.includes(source)) {
          const { error } = await checkAppInfoSource(source, lowerDomain, method);
          if (error) return NextResponse.json({ success: false, error }, { status: 400 });
        }
      }
      metadata.appInfoSources = nextSources;
    }

    const clearingOAuthClientId =
      body.oauthClientId === null || (typeof body.oauthClientId === 'string' && body.oauthClientId.trim() === '');
    const existingOAuthClientId = existing.oauthClientId ?? null;
    const shouldSyncOAuth =
      requestedOAuthClientId !== null || (body.syncMetadata === true && Boolean(existingOAuthClientId) && !clearingOAuthClientId);
    let oauthClientChanged = false;
    let syncedPolicies: Pick<SyncedOAuthClientMetadata, 'privacyPolicyUrl' | 'termsOfServiceUrl'> | null = null;

    if (clearingOAuthClientId) {
      metadata.oauthClientId = null;
      metadata.appName = null;
      metadata.appUrl = null;
      metadata.metadataSyncedAt = null;
      oauthClientChanged = Boolean(existingOAuthClientId);
    } else if (shouldSyncOAuth) {
      const targetClientId = requestedOAuthClientId ?? existingOAuthClientId!;
      const syncResult = await fetchAndValidateOAuthClientMetadata(targetClientId, lowerDomain, method);
      if (!syncResult.ok) {
        const output: NetAtpassportVerifyUpdate.Output = { success: false, error: syncResult.error };
        return NextResponse.json(output, { status: 400 });
      }
      metadata.oauthClientId = syncResult.metadata.oauthClientId;
      metadata.appName = syncResult.metadata.appName;
      metadata.appUrl = syncResult.metadata.appUrl;
      metadata.metadataSyncedAt = syncResult.metadata.metadataSyncedAt;
      syncedPolicies = {
        privacyPolicyUrl: syncResult.metadata.privacyPolicyUrl,
        termsOfServiceUrl: syncResult.metadata.termsOfServiceUrl,
      };
      oauthClientChanged = syncResult.metadata.oauthClientId !== existingOAuthClientId;
    }

    if (body.appName !== undefined && !shouldSyncOAuth) {
      if (body.appName === null) {
        metadata.appName = null;
      } else if (typeof body.appName === 'string') {
        const sanitized = sanitizePlainText(body.appName, MAX_APP_NAME_LENGTH);
        metadata.appName = sanitized || null;
      } else {
        return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 });
      }
    }

    // Policy URLs:
    // - Explicit request values are treated as manual overrides (validated and saved),
    //   even while a manual oauthClientId is configured.
    // - Without an explicit request value: synced OAuth metadata value wins, otherwise
    //   the stored value is preserved (same client) or cleared when replacing/clearing
    //   an existing OAuth client.
    // - No manual oauthClientId: manual values (existing + patch); AT Store-managed OAuth
    //   policies are prioritized at final validation via resolveDomainDisplay.
    const finalOAuthClientId = metadata.oauthClientId !== undefined ? metadata.oauthClientId : existingOAuthClientId;
    const policyFields = ['privacyPolicyUrl', 'termsOfServiceUrl'] as const;
    try {
      for (const field of policyFields) {
        if (body[field] !== undefined) {
          metadata[field] = normalizeVerifiedDomainUrl(body[field], lowerDomain, method);
          continue;
        }
        if (finalOAuthClientId) {
          if (syncedPolicies) {
            const syncedValue = syncedPolicies[field];
            if (syncedValue) {
              metadata[field] = syncedValue;
            } else if (oauthClientChanged && existingOAuthClientId) {
              // Replacing an OAuth client must not inherit the previous client's policy URLs.
              metadata[field] = null;
            }
            // Same client re-sync or first OAuth setup keeps existing stored values as fallback.
          }
          // Without a fresh sync, preserve the stored value for this field.
        } else if (oauthClientChanged) {
          // Clearing an OAuth client must not leave the old client's synced policy URLs behind.
          metadata[field] = null;
        }
      }
    } catch {
      const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'invalid_policy_url' };
      return NextResponse.json(output, { status: 400 });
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
          boarding: true,
          disallowHash: true,
          allowSubdomain: true,
        });
        if (normalizedBoardingUrl !== undefined) {
          metadata.boardingUrl = normalizedBoardingUrl;
        }
      } catch {
        const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'invalid_boarding_url' };
        return NextResponse.json(output, { status: 400 });
      }
    }

    // Direct login (boardingUrl) requires both a privacy policy and terms of service
    // in the final state of the domain, including AT Store-managed OAuth policies.
    const mergedDomain = applyMetadataPatch(existing, metadata);
    if (mergedDomain.boardingUrl) {
      const display = resolveDomainDisplay(mergedDomain);
      if (!display.privacyPolicyUrl || !display.termsOfServiceUrl) {
        const output: NetAtpassportVerifyUpdate.Output = { success: false, error: 'policy_required' };
        return NextResponse.json(output, { status: 400 });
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
