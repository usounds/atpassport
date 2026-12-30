import { beforeEach, describe, expect, it, vi } from 'vitest';
import { refreshProfile } from '../atstore-profile';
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
});
