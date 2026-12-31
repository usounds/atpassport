import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isProfileStale, refreshProfile } from '../atstore-profile';
import { toVerifiedDomainView } from '../verified-domain-view';
import type { VerifiedDomain } from '../security';

const { lookup, metadata, send } = vi.hoisted(() => ({ lookup: vi.fn(), metadata: vi.fn(), send: vi.fn() }));
vi.mock('../atstore', () => ({ lookupAppInfoBySources: lookup }));
vi.mock('../oauth-client-metadata-fetch', () => ({ fetchAndValidateOAuthClientMetadata: metadata }));
vi.mock('../db', () => ({ db: { send }, VERIFIED_DOMAINS_TABLE_NAME: 'domains' }));

const domain: VerifiedDomain = {
  appInfoSources: ['atstore'],
  domain: 'app.example',
  verifiedByDid: 'did:plc:dev',
  verifiedAt: 'v1',
  status: 'approved',
};
const oauthClientId = 'https://app.example/client.json';
const iconUrl = 'https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:dev/icon@jpeg';
const heroImageUrl = 'https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:dev/cover@jpeg';
const screenshotUrls = ['https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:dev/screenshot@jpeg'];
const localized = { en: { name: 'App', description: 'Fresh EN' } };

describe('at-store profile refresh', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    lookup.mockResolvedValue({
      data: {
        name: 'Catalog App',
        externalUrl: 'https://app.example/',
        description: 'Fresh',
        fullDescription: 'Fresh long description',
        iconUrl,
        heroImageUrl,
        screenshotUrls,
        localized,
        publishedByDeveloper: true,
        categorySlugs: ['tools'],
        appTags: ['photo'],
        oauthClientId,
      },
    });
    metadata.mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId,
        appName: 'OAuth App',
        appUrl: 'https://app.example/app',
        privacyPolicyUrl: 'https://app.example/oauth-privacy',
        termsOfServiceUrl: 'https://app.example/oauth-terms',
        metadataSyncedAt: '2026-12-29T00:00:00.000Z',
      },
    });
    send.mockResolvedValue({ Attributes: { ...domain, externalAppInfoName: 'OAuth App' } });
  });

  it('does not fetch app info when appInfoSources is manual and no manual oauthClientId exists', async () => {
    await refreshProfile({ ...domain, appInfoSources: ['manual'], externalAppInfoCategorySlugs: ['tools'] });
    expect(lookup).not.toHaveBeenCalled();
    expect(metadata).not.toHaveBeenCalled();
  });

  it('skips fresh profiles and shares concurrent requests while writing only atstore* cache fields', async () => {
    await refreshProfile({
      ...domain,
      externalAppInfoSourcesKey: 'atstore',
      externalAppInfoCheckedAt: Date.now(),
      externalAppInfoIconUrl: null,
      externalAppInfoHeroImageUrl: null,
      externalAppInfoScreenshotUrls: [],
      externalAppInfoFullDescription: null,
      externalAppInfoLocalized: null,
      externalAppInfoFieldSources: null,
      externalAppInfoAppTags: [],
      atstorePublishedByDeveloper: null,
      atstoreOAuthClientId: null,
    });
    expect(lookup).not.toHaveBeenCalled();

    const [updated] = await Promise.all([refreshProfile(domain), refreshProfile(domain)]);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(updated.externalAppInfoName).toBe('OAuth App');
    const values = send.mock.calls[0][0].input.ExpressionAttributeValues;
    expect(values).toMatchObject({
      ':expectedDid': domain.verifiedByDid,
      ':expectedVerifiedAt': 'v1',
      ':externalAppInfoSourcesKey': 'atstore',
      ':externalAppInfoDescription': 'Fresh',
      ':externalAppInfoFullDescription': 'Fresh long description',
      ':externalAppInfoIconUrl': iconUrl,
      ':externalAppInfoHeroImageUrl': heroImageUrl,
      ':externalAppInfoScreenshotUrls': screenshotUrls,
      ':externalAppInfoLocalized': localized,
      ':externalAppInfoFieldSources': { name: 'atstore' },
      ':atstorePublishedByDeveloper': true,
      ':externalAppInfoCategorySlugs': ['tools'],
      ':externalAppInfoAppTags': ['photo'],
      ':atstoreOAuthClientId': oauthClientId,
      ':externalAppInfoName': 'OAuth App',
      ':externalAppInfoUrl': 'https://app.example/app',
      ':atstorePrivacyPolicyUrl': 'https://app.example/oauth-privacy',
      ':atstoreTermsOfServiceUrl': 'https://app.example/oauth-terms',
      ':atstoreOAuthSyncedAt': '2026-12-29T00:00:00.000Z',
    });
    expect(values).not.toHaveProperty(':description');
    expect(values).not.toHaveProperty(':oauthClientId');
    expect(values).not.toHaveProperty(':privacyPolicyUrl');
    expect(values).not.toHaveProperty(':termsOfServiceUrl');
    expect(values).not.toHaveProperty(':appName');
    expect(values).not.toHaveProperty(':appUrl');
  });

  it('backfills fresh profiles missing app tags metadata', async () => {
    const freshWithoutAppTags = {
      ...domain,
      externalAppInfoSourcesKey: 'atstore',
      externalAppInfoCheckedAt: Date.now(),
      externalAppInfoIconUrl: null,
      externalAppInfoHeroImageUrl: null,
      externalAppInfoScreenshotUrls: [],
      externalAppInfoFullDescription: null,
      externalAppInfoLocalized: null,
      externalAppInfoFieldSources: null,
      atstorePublishedByDeveloper: true,
      atstoreOAuthClientId: oauthClientId,
      atstoreOAuthSyncedAt: new Date().toISOString(),
    };
    expect(isProfileStale(freshWithoutAppTags)).toBe(true);
    await refreshProfile(freshWithoutAppTags);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].input.ExpressionAttributeValues).toMatchObject({
      ':externalAppInfoAppTags': ['photo'],
    });
  });

  it('backfills fresh profiles missing screenshot metadata', async () => {
    await refreshProfile({
      ...domain,
      externalAppInfoSourcesKey: 'atstore',
      externalAppInfoCheckedAt: Date.now(),
      externalAppInfoIconUrl: null,
      externalAppInfoHeroImageUrl: null,
      externalAppInfoFullDescription: null,
      externalAppInfoLocalized: null,
      externalAppInfoFieldSources: null,
      externalAppInfoAppTags: [],
      atstorePublishedByDeveloper: null,
      atstoreOAuthClientId: null,
    });
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].input.ExpressionAttributeValues).toMatchObject({
      ':externalAppInfoIconUrl': iconUrl,
      ':externalAppInfoHeroImageUrl': heroImageUrl,
      ':externalAppInfoScreenshotUrls': screenshotUrls,
      ':externalAppInfoFullDescription': 'Fresh long description',
      ':externalAppInfoLocalized': localized,
      ':externalAppInfoFieldSources': { name: 'atstore' },
      ':atstorePublishedByDeveloper': true,
      ':atstoreOAuthClientId': oauthClientId,
    });
  });

  it('never overwrites manual description, privacyPolicyUrl, or oauthClientId with external cache data', async () => {
    const manualOAuth = 'https://app.example/manual-client.json';
    await refreshProfile({
      ...domain,
      description: 'Manual',
      privacyPolicyUrl: 'https://app.example/manual-privacy',
      oauthClientId: manualOAuth,
      metadataSyncedAt: new Date().toISOString(),
    });
    const values = send.mock.calls[0][0].input.ExpressionAttributeValues;
    expect(values).not.toHaveProperty(':description');
    expect(values).not.toHaveProperty(':privacyPolicyUrl');
    expect(values).not.toHaveProperty(':oauthClientId');
    expect(values[':atstoreOAuthClientId']).toBe(oauthClientId);
  });

  it('allows manual OAuth when at-store discovers a client ID but cannot fetch its metadata', async () => {
    metadata.mockResolvedValue({ ok: false });
    const previous = { ...domain, atstoreOAuthClientId: 'https://app.example/old.json',
      atstoreOAuthSyncedAt: '2026-12-29T00:00:00.000Z' };
    await refreshProfile(previous);
    const values = send.mock.calls[0][0].input.ExpressionAttributeValues;
    expect(values).toMatchObject({ ':atstoreOAuthClientId': oauthClientId, ':atstoreOAuthSyncedAt': null });
    expect(toVerifiedDomainView({ ...previous, atstoreOAuthClientId: oauthClientId, atstoreOAuthSyncedAt: null }).atstoreOAuthManaged).toBeUndefined();
    expect(toVerifiedDomainView({ ...domain, atstoreOAuthClientId: oauthClientId, atstoreOAuthSyncedAt: '2026-12-29T00:00:00.000Z' }).atstoreOAuthManaged).toBe(true);
  });

  it('retains valid cached links on OAuth metadata fetch failure', async () => {
    metadata.mockResolvedValue({ ok: false });
    await refreshProfile({
      ...domain,
      atstoreOAuthClientId: oauthClientId,
      atstorePrivacyPolicyUrl: 'https://app.example/existing-privacy',
    });
    const values = send.mock.calls[0][0].input.ExpressionAttributeValues;
    expect(values[':externalAppInfoDescription']).toBe('Fresh');
    expect(values).not.toHaveProperty(':atstorePrivacyPolicyUrl');
  });

  it('skips fetching manual OAuth metadata when metadataSyncedAt is fresh', async () => {
    await refreshProfile({
      ...domain,
      oauthClientId,
      metadataSyncedAt: new Date().toISOString(),
      atstoreOAuthClientId: oauthClientId,
      atstoreOAuthSyncedAt: new Date().toISOString(),
      externalAppInfoSourcesKey: 'atstore',
      externalAppInfoCheckedAt: Date.now(),
      externalAppInfoIconUrl: null,
      externalAppInfoHeroImageUrl: null,
      externalAppInfoScreenshotUrls: [],
      externalAppInfoFullDescription: null,
      externalAppInfoLocalized: null,
      externalAppInfoFieldSources: null,
      externalAppInfoAppTags: [],
      atstorePublishedByDeveloper: true,
    });
    expect(lookup).not.toHaveBeenCalled();
    expect(metadata).not.toHaveBeenCalled();
  });

  it('refreshes stale manual OAuth metadata on manual-only domains without calling external lookup', async () => {
    await refreshProfile({
      ...domain,
      appInfoSources: ['manual'],
      oauthClientId,
      metadataSyncedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
    });
    expect(lookup).not.toHaveBeenCalled();
    expect(metadata).toHaveBeenCalledWith(oauthClientId, 'app.example', 'oauth');
    const values = send.mock.calls[0][0].input.ExpressionAttributeValues;
    expect(values).toMatchObject({ ':oauthClientId': oauthClientId });
    expect(values).not.toHaveProperty(':atstoreOAuthClientId');
  });

  it('preserves stored manual OAuth policy URLs when the same client re-sync lacks them', async () => {
    metadata.mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId,
        appName: 'OAuth App',
        appUrl: null,
        privacyPolicyUrl: null,
        termsOfServiceUrl: null,
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
    });
    await refreshProfile({
      ...domain,
      appInfoSources: ['manual'],
      oauthClientId,
      privacyPolicyUrl: 'https://app.example/manual-privacy',
      termsOfServiceUrl: 'https://app.example/manual-terms',
      metadataSyncedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
    });
    expect(metadata).toHaveBeenCalledWith(oauthClientId, 'app.example', 'oauth');
    const values = send.mock.calls[0][0].input.ExpressionAttributeValues;
    expect(values).toMatchObject({ ':oauthClientId': oauthClientId });
    expect(values).not.toHaveProperty(':privacyPolicyUrl');
    expect(values).not.toHaveProperty(':termsOfServiceUrl');
  });

  it('preserves AT Store policy URLs on same-client re-sync and clears them for a changed client', async () => {
    metadata.mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId,
        appName: 'OAuth App',
        appUrl: null,
        privacyPolicyUrl: null,
        termsOfServiceUrl: null,
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
    });

    await refreshProfile({
      ...domain,
      externalAppInfoSourcesKey: 'atstore',
      externalAppInfoCheckedAt: Date.now(),
      externalAppInfoIconUrl: null,
      externalAppInfoHeroImageUrl: null,
      externalAppInfoScreenshotUrls: [],
      externalAppInfoFullDescription: null,
      externalAppInfoLocalized: null,
      externalAppInfoFieldSources: null,
      externalAppInfoAppTags: [],
      atstorePublishedByDeveloper: true,
      atstoreOAuthClientId: oauthClientId,
      atstoreOAuthSyncedAt: '2026-01-01T00:00:00.000Z',
      atstorePrivacyPolicyUrl: 'https://app.example/existing-privacy',
      atstoreTermsOfServiceUrl: 'https://app.example/existing-terms',
    });
    expect(lookup).not.toHaveBeenCalled();
    const sameClientValues = send.mock.calls[0][0].input.ExpressionAttributeValues;
    expect(sameClientValues).not.toHaveProperty(':atstorePrivacyPolicyUrl');
    expect(sameClientValues).not.toHaveProperty(':atstoreTermsOfServiceUrl');

    send.mockClear();
    await refreshProfile({
      ...domain,
      atstoreOAuthClientId: 'https://app.example/old-client.json',
      atstoreOAuthSyncedAt: '2026-12-29T00:00:00.000Z',
      atstorePrivacyPolicyUrl: 'https://app.example/old-privacy',
      atstoreTermsOfServiceUrl: 'https://app.example/old-terms',
    });
    const changedClientValues = send.mock.calls[0][0].input.ExpressionAttributeValues;
    expect(changedClientValues).toMatchObject({
      ':atstoreOAuthClientId': oauthClientId,
      ':atstorePrivacyPolicyUrl': null,
      ':atstoreTermsOfServiceUrl': null,
    });
  });

  it('disables boardingUrl in the same sync when the final state lacks required policies', async () => {
    metadata.mockResolvedValue({
      ok: true,
      metadata: {
        oauthClientId,
        appName: null,
        appUrl: null,
        privacyPolicyUrl: null,
        termsOfServiceUrl: null,
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
    });
    await refreshProfile({
      ...domain,
      appInfoSources: ['manual'],
      oauthClientId,
      boardingUrl: 'https://app.example/callback',
      metadataSyncedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
    });
    const input = send.mock.calls[0][0].input;
    expect(input.UpdateExpression).toMatch(/REMOVE .*#boardingUrl/);
    expect(input.ExpressionAttributeNames['#boardingUrl']).toBe('boardingUrl');
    expect(input.ExpressionAttributeValues).not.toHaveProperty(':boardingUrl');
  });

  it('keeps boardingUrl when policies are complete after sync', async () => {
    await refreshProfile({
      ...domain,
      appInfoSources: ['manual'],
      oauthClientId,
      boardingUrl: 'https://app.example/callback',
      privacyPolicyUrl: 'https://app.example/manual-privacy',
      termsOfServiceUrl: 'https://app.example/manual-terms',
      metadataSyncedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
    });
    const input = send.mock.calls[0][0].input;
    expect(input.UpdateExpression).not.toContain('#boardingUrl');
  });

  it('advances verifiedAt and includes the shared optimistic-lock version condition', async () => {
    const verifiedAt = '2999-01-01T00:00:00.000Z';
    await refreshProfile({ ...domain, verifiedAt });
    const input = send.mock.calls[0][0].input;
    expect(input.UpdateExpression).toContain('#version = :nextVerifiedAt');
    expect(input.ConditionExpression).toContain('#version = :expectedVerifiedAt');
    expect(input.ExpressionAttributeValues).toMatchObject({
      ':expectedVerifiedAt': verifiedAt,
      ':nextVerifiedAt': '2999-01-01T00:00:00.001Z',
    });
  });

  it('returns the latest record without throwing when the sync update hits a version conflict', async () => {
    const latest: VerifiedDomain = {
      ...domain,
      verifiedAt: '2026-12-30T00:00:00.000Z',
      appName: 'Updated Concurrently',
    };
    send
      .mockRejectedValueOnce(Object.assign(new Error('conditional check failed'), { name: 'ConditionalCheckFailedException' }))
      .mockResolvedValueOnce({ Item: latest });

    const result = await refreshProfile(domain);
    expect(result).toEqual(latest);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('returns the original domain when the conflict refetch belongs to another DID', async () => {
    const otherOwnerRecord: VerifiedDomain = {
      ...domain,
      verifiedByDid: 'did:plc:new-owner',
      verifiedAt: '2026-12-30T00:00:00.000Z',
      appName: 'New Owner Private App',
    };
    send
      .mockRejectedValueOnce(Object.assign(new Error('conditional check failed'), { name: 'ConditionalCheckFailedException' }))
      .mockResolvedValueOnce({ Item: otherOwnerRecord });

    const result = await refreshProfile(domain);
    expect(result).toBe(domain);
  });

  it('returns the original domain when the conflict refetch is unavailable', async () => {
    send
      .mockRejectedValueOnce(Object.assign(new Error('conditional check failed'), { name: 'ConditionalCheckFailedException' }))
      .mockResolvedValueOnce({});

    const result = await refreshProfile(domain);
    expect(result).toBe(domain);
  });

  it('allows a backdated retry write after a recent write by relying only on the version condition', async () => {
    metadata.mockResolvedValueOnce({ ok: false, error: 'oauth_metadata_fetch_failed', message: 'fetch failed' });
    const recentCheckedAt = Date.now();
    await refreshProfile({
      ...domain,
      appInfoSources: ['manual'],
      oauthClientId,
      metadataSyncedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      externalAppInfoCheckedAt: recentCheckedAt,
    });
    const input = send.mock.calls[0][0].input;
    expect(input.ConditionExpression).not.toContain('externalAppInfoCheckedAt');
    expect(input.ConditionExpression).toContain('#version = :expectedVerifiedAt');
    expect(input.UpdateExpression).toContain('#externalAppInfoCheckedAt = :externalAppInfoCheckedAt');
    expect(input.ExpressionAttributeValues[':externalAppInfoCheckedAt']).toBeLessThan(recentCheckedAt);
  });

  it('allows an at-store client-change failure retry write with a recent externalAppInfoCheckedAt', async () => {
    metadata.mockResolvedValueOnce({ ok: false, error: 'oauth_metadata_fetch_failed', message: 'fetch failed' });
    const recentCheckedAt = Date.now();
    await refreshProfile({
      ...domain,
      appInfoSources: ['atstore', 'tokimeki'],
      externalAppInfoSourcesKey: 'atstore',
      externalAppInfoCheckedAt: recentCheckedAt,
      externalAppInfoIconUrl: null,
      externalAppInfoHeroImageUrl: null,
      externalAppInfoScreenshotUrls: [],
      externalAppInfoFullDescription: null,
      externalAppInfoLocalized: null,
      externalAppInfoFieldSources: null,
      externalAppInfoAppTags: [],
      atstorePublishedByDeveloper: true,
      atstoreOAuthClientId: 'https://app.example/old-client.json',
      atstoreOAuthSyncedAt: '2026-12-29T00:00:00.000Z',
      atstorePrivacyPolicyUrl: 'https://app.example/old-privacy',
      atstoreTermsOfServiceUrl: 'https://app.example/old-terms',
    });
    const input = send.mock.calls[0][0].input;
    expect(input.ConditionExpression).not.toContain('externalAppInfoCheckedAt');
    expect(input.ConditionExpression).toContain('#version = :expectedVerifiedAt');
    expect(input.ExpressionAttributeValues).toMatchObject({
      ':atstoreOAuthSyncedAt': null,
      ':atstorePrivacyPolicyUrl': null,
      ':atstoreTermsOfServiceUrl': null,
    });
    expect(input.ExpressionAttributeValues[':externalAppInfoCheckedAt']).toBeLessThan(recentCheckedAt);
  });

  it('defers manual OAuth retries until oauthMetadataRetryAt and clears the retry field on success', async () => {
    const staleSyncedAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    const initial: VerifiedDomain = {
      ...domain,
      appInfoSources: ['manual'],
      oauthClientId,
      metadataSyncedAt: staleSyncedAt,
    };
    metadata.mockResolvedValueOnce({ ok: false, error: 'oauth_metadata_fetch_failed', message: 'fetch failed' });

    await refreshProfile(initial);
    const failureValues = send.mock.calls[0][0].input.ExpressionAttributeValues;
    const retryAt = failureValues[':oauthMetadataRetryAt'];
    expect(typeof retryAt).toBe('number');
    expect(retryAt as number).toBeGreaterThan(Date.now());

    const failedDomain: VerifiedDomain = {
      ...initial,
      oauthMetadataRetryAt: retryAt as number,
      externalAppInfoCheckedAt: failureValues[':externalAppInfoCheckedAt'] as number,
    };
    expect(isProfileStale(failedDomain)).toBe(false);

    metadata.mockClear();
    send.mockClear();
    await refreshProfile(failedDomain);
    expect(metadata).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();

    const expiredDomain: VerifiedDomain = { ...failedDomain, oauthMetadataRetryAt: Date.now() - 1 };
    metadata.mockResolvedValueOnce({
      ok: true,
      metadata: {
        oauthClientId,
        appName: 'OAuth App',
        appUrl: null,
        privacyPolicyUrl: null,
        termsOfServiceUrl: null,
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
    });
    expect(isProfileStale(expiredDomain)).toBe(true);

    await refreshProfile(expiredDomain);
    expect(metadata).toHaveBeenCalledWith(oauthClientId, 'app.example', 'oauth');
    const successInput = send.mock.calls[0][0].input;
    expect(successInput.UpdateExpression).toContain('REMOVE #oauthMetadataRetryAt');
    expect(successInput.ExpressionAttributeNames['#oauthMetadataRetryAt']).toBe('oauthMetadataRetryAt');
    expect(successInput.ExpressionAttributeValues).not.toHaveProperty(':oauthMetadataRetryAt');
  });

  it('defers AT Store OAuth retries until atstoreOAuthRetryAt and clears the retry field on success', async () => {
    const staleAtStore: VerifiedDomain = {
      ...domain,
      externalAppInfoSourcesKey: 'atstore',
      externalAppInfoCheckedAt: Date.now(),
      externalAppInfoIconUrl: null,
      externalAppInfoHeroImageUrl: null,
      externalAppInfoScreenshotUrls: [],
      externalAppInfoFullDescription: null,
      externalAppInfoLocalized: null,
      externalAppInfoFieldSources: null,
      externalAppInfoAppTags: [],
      atstorePublishedByDeveloper: true,
      atstoreOAuthClientId: oauthClientId,
      atstoreOAuthSyncedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
    };
    metadata.mockResolvedValueOnce({ ok: false, error: 'oauth_metadata_fetch_failed', message: 'fetch failed' });

    await refreshProfile(staleAtStore);
    const failureValues = send.mock.calls[0][0].input.ExpressionAttributeValues;
    const retryAt = failureValues[':atstoreOAuthRetryAt'];
    expect(typeof retryAt).toBe('number');
    expect(retryAt as number).toBeGreaterThan(Date.now());

    const failedStore: VerifiedDomain = {
      ...staleAtStore,
      atstoreOAuthRetryAt: retryAt as number,
      externalAppInfoCheckedAt: failureValues[':externalAppInfoCheckedAt'] as number,
    };
    expect(isProfileStale(failedStore)).toBe(false);

    metadata.mockClear();
    send.mockClear();
    await refreshProfile(failedStore);
    expect(metadata).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();

    const expiredStore: VerifiedDomain = { ...failedStore, atstoreOAuthRetryAt: Date.now() - 1 };
    metadata.mockResolvedValueOnce({
      ok: true,
      metadata: {
        oauthClientId,
        appName: 'OAuth App',
        appUrl: null,
        privacyPolicyUrl: 'https://app.example/oauth-privacy',
        termsOfServiceUrl: 'https://app.example/oauth-terms',
        metadataSyncedAt: '2026-12-30T00:00:00.000Z',
      },
    });
    expect(isProfileStale(expiredStore)).toBe(true);

    await refreshProfile(expiredStore);
    expect(metadata).toHaveBeenCalledWith(oauthClientId, 'app.example', 'oauth');
    const successInput = send.mock.calls[0][0].input;
    expect(successInput.UpdateExpression).toContain('REMOVE #atstoreOAuthRetryAt');
    expect(successInput.ExpressionAttributeNames['#atstoreOAuthRetryAt']).toBe('atstoreOAuthRetryAt');
    expect(successInput.ExpressionAttributeValues).not.toHaveProperty(':atstoreOAuthRetryAt');
  });

  it('serializes concurrent refresh attempts via verifiedAt and returns the latest record on conflict', async () => {
    const firstLatest: VerifiedDomain = {
      ...domain,
      verifiedAt: '2026-12-30T00:00:00.000Z',
      externalAppInfoCheckedAt: Date.now(),
    };
    send
      .mockResolvedValueOnce({ Attributes: firstLatest })
      .mockRejectedValueOnce(Object.assign(new Error('conditional check failed'), { name: 'ConditionalCheckFailedException' }))
      .mockResolvedValueOnce({ Item: firstLatest });

    const [first, second] = await Promise.all([
      refreshProfile({ ...domain, verifiedAt: '2026-01-01T00:00:00.000Z' }),
      refreshProfile({ ...domain, verifiedAt: '2026-01-02T00:00:00.000Z' }),
    ]);

    expect(first).toEqual(firstLatest);
    expect(second).toEqual(firstLatest);
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[1][0].input.ConditionExpression).not.toContain('externalAppInfoCheckedAt');
  });
});
