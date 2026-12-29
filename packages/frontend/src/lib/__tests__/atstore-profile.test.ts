import { beforeEach, describe, expect, it, vi } from 'vitest';
import { refreshProfile } from '../atstore-profile';
import type { VerifiedDomain } from '../security';

const { lookup, metadata, send } = vi.hoisted(() => ({ lookup: vi.fn(), metadata: vi.fn(), send: vi.fn() }));
vi.mock('../atstore', () => ({ lookupAppInfoBySources: lookup }));
vi.mock('../oauth-client-metadata-fetch', () => ({ fetchAndValidateOAuthClientMetadata: metadata }));
vi.mock('../db', () => ({ db: { send }, VERIFIED_DOMAINS_TABLE_NAME: 'domains' }));

const domain: VerifiedDomain = { appInfoSources: ['atstore'], domain: 'app.example', verifiedByDid: 'did:plc:dev', verifiedAt: 'v1', status: 'approved' };
const oauthClientId = 'https://app.example/client.json';
const iconUrl = 'https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:dev/icon@jpeg';
const localized = { en: { name: 'App', description: 'Fresh EN' } };
describe('at-store profile refresh', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    lookup.mockResolvedValue({
      data: {
        description: 'Fresh',
        fullDescription: 'Fresh long description',
        iconUrl,
        localized,
        publishedByDeveloper: true,
        categorySlugs: ['tools'],
        oauthClientId,
      },
    });
    metadata.mockResolvedValue({ ok: true, metadata: { oauthClientId, appName: 'App' } });
    send.mockResolvedValue({ Attributes: { ...domain, appName: 'App' } });
  });

  it('does not fetch app info when appInfoSources is manual', async () => {
    await refreshProfile({ ...domain, appInfoSources: ['manual'], atstoreCategorySlugs: ['tools'] });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('skips fresh profiles and shares concurrent requests', async () => {
    await refreshProfile({
      ...domain,
      atstoreProfileCheckedAt: Date.now(),
      atstoreIconUrl: null,
      atstoreFullDescription: null,
      atstoreLocalized: null,
      atstorePublishedByDeveloper: null,
    });
    expect(lookup).not.toHaveBeenCalled();
    const [updated] = await Promise.all([refreshProfile(domain), refreshProfile(domain)]);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(updated.appName).toBe('App');
    expect(send.mock.calls[0][0].input.ExpressionAttributeValues).toMatchObject({
      ':expectedDid': domain.verifiedByDid,
      ':expectedVerifiedAt': 'v1',
      ':description': 'Fresh',
      ':atstoreFullDescription': 'Fresh long description',
      ':atstoreIconUrl': iconUrl,
      ':atstoreLocalized': localized,
      ':atstorePublishedByDeveloper': true,
      ':atstoreCategorySlugs': ['tools'],
      ':atstoreOAuthClientId': oauthClientId,
    });
  });

  it('backfills fresh profiles missing icon, full description, localized, or publishedByDeveloper metadata', async () => {
    await refreshProfile({
      ...domain,
      atstoreProfileCheckedAt: Date.now(),
      atstoreIconUrl: null,
      atstoreFullDescription: null,
      atstoreLocalized: null,
    });
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].input.ExpressionAttributeValues).toMatchObject({
      ':atstoreIconUrl': iconUrl,
      ':atstoreFullDescription': 'Fresh long description',
      ':atstoreLocalized': localized,
      ':atstorePublishedByDeveloper': true,
    });
  });

  it('preserves manual values', async () => {
    await refreshProfile({ ...domain, description: 'Manual', privacyPolicyUrl: 'https://app.example/privacy' });
    expect(metadata).not.toHaveBeenCalled();
    expect(send.mock.calls[0][0].input.ExpressionAttributeValues).not.toHaveProperty(':description');
  });

  it('updates imported descriptions and retains valid links on OAuth failure', async () => {
    metadata.mockResolvedValue({ ok: false });
    await refreshProfile({ ...domain, description: 'Old', atstoreDescription: 'Old', oauthClientId });
    const values = send.mock.calls[0][0].input.ExpressionAttributeValues;
    expect(values[':description']).toBe('Fresh');
    expect(values).not.toHaveProperty(':privacyPolicyUrl');
    expect(values).not.toHaveProperty(':oauthClientId');
  });
});
