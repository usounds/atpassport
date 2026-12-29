import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { 
  DomainUpdateConflictError,
  verifyDomain, 
  getVerifiedDomainFromDb, 
  verifyDomainInDb,
  updateVerifiedDomainInDb,
  deleteVerifiedDomainFromDb,
  getPublicVerifiedDomains,
  getVerifiedDomainsByDid
} from '../security';
import { db } from '../db';

describe('Security Library', () => {
  describe('verifyDomain', () => {
    it('should verify exact domain match', () => {
      const result = verifyDomain('example.com', ['example.com']);
      expect(result.verified).toBe(true);
      expect(result.reason).toBe('match');
    });

    it('should verify subdomain match', () => {
      const result = verifyDomain('sub.example.com', ['example.com']);
      expect(result.verified).toBe(true);
      expect(result.reason).toBe('match');
    });

    it('should allow localhost and ip', () => {
      const resp1 = verifyDomain('localhost', []);
      expect(resp1.verified).toBe(true);
      expect(resp1.reason).toBe('localhost');

      const resp2 = verifyDomain('127.0.0.1', []);
      expect(resp2.verified).toBe(true);
      expect(resp2.reason).toBe('localhost');

      const resp3 = verifyDomain('myapp.localhost', []);
      expect(resp3.verified).toBe(true);
      expect(resp3.reason).toBe('localhost');

      const resp4 = verifyDomain('dev.local', []); // Should NOT be localhost
      expect(resp4.reason).toBe('unverified');
    });

    it('should reject banned domains', () => {
      expect(verifyDomain('evil.example.com', ['evil.example.com']).verified).toBe(false);
    });

    it('should skip infrastructure domains during handle verification', () => {
      // If a user has handle "user.bsky.social", it should NOT verify "bsky.social" or "*.bsky.social"
      const result = verifyDomain('bsky.social', ['user.bsky.social']);
      expect(result.verified).toBe(false);
      expect(result.reason).toBe('unverified');

      const result2 = verifyDomain('my.bsky.social', ['user.bsky.social']);
      expect(result2.verified).toBe(false);
    });
  });

  describe('Database Operations', () => {
    beforeEach(() => {
      vi.stubEnv('NODE_ENV', 'development');
      vi.stubEnv('AWS_ACCESS_KEY_ID', ''); 
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });

    it('should verify and retrieve a domain', async () => {
      const domain = 'test.com';
      await verifyDomainInDb(domain, 'did:1', true, 'oauth', {
        privacyPolicyUrl: 'https://test.com/privacy',
        termsOfServiceUrl: 'https://test.com/legal/terms',
      });
      const result = await getVerifiedDomainFromDb(domain);
      expect(result?.domain).toBe(domain);
      expect(result?.privacyPolicyUrl).toBe('https://test.com/privacy');
      expect(result?.termsOfServiceUrl).toBe('https://test.com/legal/terms');
    });

    it('should handle production mode (real DB call)', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('AWS_ACCESS_KEY_ID', 'fake');
      
      const mockSend = vi.spyOn(db, 'send').mockResolvedValue({ Item: { domain: 'prod.com' } } as never);
      
      const result = await getVerifiedDomainFromDb('prod.com');
      expect(result?.domain).toBe('prod.com');
      expect(mockSend).toHaveBeenCalled();
    });

    it('should handle DB errors gracefully', async () => {
      vi.spyOn(db, 'send').mockRejectedValue(new Error('DB Error'));
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      
      expect(await getVerifiedDomainFromDb('err.com')).toBeNull();
      expect(await getPublicVerifiedDomains()).toEqual([]);
      expect(await getVerifiedDomainsByDid('did')).toEqual([]);
      
      try {
        await verifyDomainInDb('err.com', 'd');
        expect.fail('Should have thrown error');
      } catch (e: any) {
        expect(e.message).toContain('DB Error');
      }
      
      await deleteVerifiedDomainFromDb('err.com');
      expect(consoleSpy).toHaveBeenCalled();
      
      consoleSpy.mockRestore();
    });

    it('should filter public domains correctly', async () => {
      await verifyDomainInDb('pub.com', 'did:1', true);
      await verifyDomainInDb('priv.com', 'did:1', false);
      
      const publicOnes = await getPublicVerifiedDomains();
      expect(publicOnes.some(d => d.domain === 'pub.com')).toBe(true);
      expect(publicOnes.some(d => d.domain === 'priv.com')).toBe(false);
    });

    it('should find domains by DID', async () => {
      const did = 'did:specific';
      await verifyDomainInDb('mine.com', did);
      const mine = await getVerifiedDomainsByDid(did);
      expect(mine[0].domain).toBe('mine.com');
    });

    it('should delete domains', async () => {
      await verifyDomainInDb('del.com', 'did:1');
      await deleteVerifiedDomainFromDb('del.com');
      expect(await getVerifiedDomainFromDb('del.com')).toBeNull();
    });

    it('should remove optional metadata attributes when set to null or omitted on replace', async () => {
      const domain = 'clear.com';
      await verifyDomainInDb(domain, 'did:1', true, 'oauth', {
        oauthClientId: 'https://clear.com/client.json',
        appName: 'Clear App',
        description: 'Some text',
        category: 'tools',
        boardingUrl: 'https://clear.com/callback',
        boardingMode: 'post',
      });
      expect((await getVerifiedDomainFromDb(domain))?.boardingUrl).toBe('https://clear.com/callback');

      await verifyDomainInDb(domain, 'did:1', true, 'oauth', {
        oauthClientId: null,
        appName: null,
        description: null,
        category: null,
        boardingUrl: null,
        boardingMode: null,
      });
      const cleared = await getVerifiedDomainFromDb(domain);
      expect(cleared).not.toBeNull();
      expect(cleared).not.toHaveProperty('oauthClientId');
      expect(cleared).not.toHaveProperty('appName');
      expect(cleared).not.toHaveProperty('description');
      expect(cleared).not.toHaveProperty('category');
      expect(cleared).not.toHaveProperty('boardingUrl');
      expect(cleared).not.toHaveProperty('boardingMode');
    });

    it('should partially update with UpdateItem SET/REMOVE and enforce optimistic lock', async () => {
      const domain = 'partial.com';
      await verifyDomainInDb(domain, 'did:1', true, 'oauth', {
        oauthClientId: 'https://partial.com/client.json',
        appName: 'Partial App',
        description: 'Keep me',
        category: 'tools',
        boardingUrl: 'https://partial.com/callback',
        boardingMode: 'post',
      });
      const initial = await getVerifiedDomainFromDb(domain);
      expect(initial).not.toBeNull();

      // Update description and clear boardingUrl/boardingMode; leave oauthClientId/appName/category undefined.
      const savedDomain = await updateVerifiedDomainInDb(
        domain,
        'did:1',
        undefined,
        {
          description: 'Updated',
          boardingUrl: null,
          boardingMode: null,
        },
        initial!.verifiedAt,
      );
      expect(savedDomain.verifiedAt).not.toBe(initial!.verifiedAt);
      expect(savedDomain.description).toBe('Updated');
      expect(savedDomain).not.toHaveProperty('boardingUrl');

      const updated = await getVerifiedDomainFromDb(domain);
      expect(updated?.description).toBe('Updated');
      expect(updated?.isPublic).toBe('true');
      expect(updated?.oauthClientId).toBe('https://partial.com/client.json');
      expect(updated?.appName).toBe('Partial App');
      expect(updated?.category).toBe('tools');
      expect(updated).not.toHaveProperty('boardingUrl');
      expect(updated).not.toHaveProperty('boardingMode');

      // Stale verifiedAt must throw DomainUpdateConflictError
      await expect(
        updateVerifiedDomainInDb(
          domain,
          'did:1',
          false,
          { description: 'Stale write' },
          initial!.verifiedAt,
        ),
      ).rejects.toBeInstanceOf(DomainUpdateConflictError);
    });
  });
});
