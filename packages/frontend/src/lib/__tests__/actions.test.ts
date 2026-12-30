import { describe, it, expect, vi, beforeEach } from 'vitest';
import { 
  touchSessionAction,
  registerHandle, 
  moveAssociation, 
  syncWithToken, 
  refreshAssociation, 
  initializeSession,
  removeAssociation,
  setPrimaryAssociation,
  updateExpressLoginAction,
  resolveActorDid,
  resolveHandle,
  resolveDidDoc,
  getVerificationStatus,
  getVerifiedDomains
} from '../actions';
import {
  getSessionUuid,
  createSessionToken,
  refreshSession,
  SESSION_COOKIE_NAME,
  setFedCmSessionCookie,
} from '../session';
import { getAssociations, getSessionAssociationsAndSettings, swapPositions, addAssociation, updateAssociation, deleteAssociation, updateExpressLoginSetting, touchSessionSafely, type AssociationWithProfile } from '../models';
import { resolveIdentity, resolveDidDocument } from '../atproto-server';
import { getUuidByShareToken, deleteShareToken } from '../share';
import { cookies, headers } from 'next/headers';
import { isRateLimited } from '../rate-limit';
import { getVerifiedDomainFromDb, getVerifiedDomainsByDid } from '../security';
import { revalidatePath } from 'next/cache';

vi.mock('../session');
vi.mock('../models');
vi.mock('../atproto-server');
vi.mock('../share');
vi.mock('../rate-limit');
vi.mock('../security');
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));
vi.mock('next/headers', () => ({
  cookies: vi.fn(),
  headers: vi.fn(),
}));

describe('Actions Library', () => {
  const mockUuid = 'test-uuid';
  const mockDid = 'did:plc:user123';
  const mockHandle = 'test.bsky.social';
  const mockCookieStore = () => ({
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // Default mock for headers
    vi.mocked(headers).mockResolvedValue({
      get: vi.fn().mockReturnValue('127.0.0.1')
    } as unknown as Headers);
    // Default mock for rate-limit
    vi.mocked(isRateLimited).mockResolvedValue(false);
    vi.stubGlobal('fetch', vi.fn());
  });

  describe('touchSessionAction', () => {
    it('skips when rate limited or session is missing', async () => {
      vi.mocked(isRateLimited).mockResolvedValueOnce(true);
      await touchSessionAction();
      expect(getSessionUuid).not.toHaveBeenCalled();

      vi.mocked(getSessionUuid).mockResolvedValueOnce(null);
      await touchSessionAction();
      expect(refreshSession).not.toHaveBeenCalled();
    });

    it('refreshes session cookie and extends handle retention when session exists', async () => {
      vi.mocked(getSessionUuid).mockResolvedValueOnce(mockUuid);
      await touchSessionAction();
      expect(refreshSession).toHaveBeenCalled();
      expect(touchSessionSafely).toHaveBeenCalledWith(mockUuid);
    });
  });

  describe('registerHandle', () => {
    it('should return rate limit error if exceeded', async () => {
      vi.mocked(isRateLimited).mockResolvedValue(true);
      const result = await registerHandle(mockHandle);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Too many requests');
    });

    it('should register a new handle successfully', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(resolveIdentity).mockResolvedValue({ did: 'did:plc:new', handle: 'new.handle', pdsUrl: 'http://pds' });
      vi.mocked(getAssociations).mockResolvedValue([]);
      vi.mocked(addAssociation).mockResolvedValue({} as AssociationWithProfile);

      const result = await registerHandle(mockHandle);

      expect(result.success).toBe(true);
      expect(addAssociation).toHaveBeenCalledWith(mockUuid, 'did:plc:new', 'new.handle', 'http://pds');
    });

    it('sets expressTargetDid when adding a second handle and Express Pass has no target yet', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(resolveIdentity).mockResolvedValue({ did: 'did:plc:second', handle: 'second.handle', pdsUrl: 'http://pds' });
      vi.mocked(getAssociations).mockResolvedValue([
        { did: 'did:plc:first', handle: 'first.handle' } as unknown as AssociationWithProfile,
      ]);
      vi.mocked(getSessionAssociationsAndSettings).mockResolvedValue({
        associations: [],
        expressLogin: true,
        expressTargetDid: null,
        expressDelay: 'long',
      });

      const result = await registerHandle('second.handle');

      expect(result.success).toBe(true);
      expect(updateExpressLoginSetting).toHaveBeenCalledWith(mockUuid, true, {
        expressTargetDid: 'did:plc:first',
        expressDelay: 'long',
      });
    });

    it('should update metadata if DID already exists', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(resolveIdentity).mockResolvedValue({ did: 'did:plc:existing', handle: 'new.handle', pdsUrl: 'http://new-pds' });
      vi.mocked(getAssociations).mockResolvedValue([{ did: 'did:plc:existing', handle: 'old.handle' } as unknown as AssociationWithProfile]);

      const result = await registerHandle(mockHandle);

      expect(result.success).toBe(true);
      expect(updateAssociation).toHaveBeenCalledWith(mockUuid, 'did:plc:existing', {
        handle: 'new.handle',
        pdsUrl: 'http://new-pds'
      });
    });

    it('should fail if pdsUrl is missing in identity', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      // pdsUrl is empty, which should trigger the early return
      vi.mocked(resolveIdentity).mockResolvedValue({ did: 'did:plc:existing', handle: 'new.handle', pdsUrl: '' });
      vi.mocked(getAssociations).mockResolvedValue([{ did: 'did:plc:existing', handle: 'old.handle' } as unknown as AssociationWithProfile]);

      const result = await registerHandle(mockHandle);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Handle not found or missing PDS');
    });

    it('should return error if handle resolution fails', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(resolveIdentity).mockResolvedValue(null);
      const result = await registerHandle(mockHandle);
      expect(result.success).toBe(false);
      expect(result.error).toBe('Handle not found or missing PDS');
    });

    it('should handle unexpected errors in registerHandle', async () => {
      vi.mocked(getSessionUuid).mockRejectedValue(new Error('Unexpected'));
      const result = await registerHandle(mockHandle);
      expect(result.success).toBe(false);
      expect(result.error).toBe('Internal server error');
    });
  });

  describe('setPrimaryAssociation', () => {
    it('should set primary association correctly', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(getAssociations).mockResolvedValue([
        { did: 'did:1', isPrimary: true } as unknown as AssociationWithProfile,
        { did: 'did:2', isPrimary: false } as unknown as AssociationWithProfile,
      ]);

      await setPrimaryAssociation('did:2' as any);

      // did:2 should become primary
      expect(updateAssociation).toHaveBeenCalledWith(mockUuid, 'did:2', { isPrimary: true });
      // did:1 should stop being primary
      expect(updateAssociation).toHaveBeenCalledWith(mockUuid, 'did:1', { isPrimary: false });
    });

    it('should skip if not authorized or no session', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(null);
      await setPrimaryAssociation(mockDid);
      expect(getAssociations).not.toHaveBeenCalled();
    });
  });

  describe('refreshAssociation', () => {
    it('should update on success', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(resolveIdentity).mockResolvedValue({ did: mockDid, handle: 'new.h', pdsUrl: 'new.p' });
      await refreshAssociation(mockDid);
      expect(updateAssociation).toHaveBeenCalled();
    });

    it('should skip if rate limited', async () => {
      vi.mocked(isRateLimited).mockResolvedValue(true);
      await expect(refreshAssociation(mockDid)).resolves.toBe(false);
      expect(updateAssociation).not.toHaveBeenCalled();
    });

    it('returns false when session is missing or identity cannot be resolved', async () => {
      vi.mocked(getSessionUuid).mockResolvedValueOnce(null);
      await expect(refreshAssociation(mockDid)).resolves.toBe(false);

      vi.mocked(getSessionUuid).mockResolvedValueOnce(mockUuid);
      vi.mocked(resolveIdentity).mockResolvedValueOnce(null);
      await expect(refreshAssociation(mockDid)).resolves.toBe(false);
    });
  });

  describe('moveAssociation', () => {
    it('should swap sort orders when moving up', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(getAssociations).mockResolvedValue([
        { did: 'did:plc:1', sortOrder: 0 } as unknown as AssociationWithProfile,
        { did: 'did:plc:2', sortOrder: 1 } as unknown as AssociationWithProfile,
      ]);

      await moveAssociation('did:plc:2', 'up');

      expect(swapPositions).toHaveBeenCalledWith(mockUuid,
        { did: 'did:plc:1', sortOrder: 0 }, { did: 'did:plc:2', sortOrder: 1 }, 0);
    });

    it('should swap sort orders when moving down', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(getAssociations).mockResolvedValue([
        { did: 'did:plc:1', sortOrder: 0 } as unknown as AssociationWithProfile,
        { did: 'did:plc:2', sortOrder: 1 } as unknown as AssociationWithProfile,
      ]);

      await moveAssociation('did:plc:1', 'down');

      expect(swapPositions).toHaveBeenCalledWith(mockUuid,
        { did: 'did:plc:1', sortOrder: 0 }, { did: 'did:plc:2', sortOrder: 1 }, 0);
    });

    it('should do nothing if DID not found', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(getAssociations).mockResolvedValue([]);
      await moveAssociation('nonexistent' as any, 'up');
      expect(swapPositions).not.toHaveBeenCalled();
    });

    it('should do nothing if moving up from index 0', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(getAssociations).mockResolvedValue([
        { did: 'did:plc:1', sortOrder: 0 } as unknown as AssociationWithProfile,
      ]);
      await moveAssociation('did:plc:1', 'up');
      expect(swapPositions).not.toHaveBeenCalled();
    });

    it('should do nothing if moving down from last index', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(getAssociations).mockResolvedValue([
        { did: 'did:plc:1', sortOrder: 0 } as unknown as AssociationWithProfile,
      ]);
      await moveAssociation('did:plc:1', 'down');
      expect(swapPositions).not.toHaveBeenCalled();
    });
  });

  describe('syncWithToken', () => {
    it('should return error if rate limited', async () => {
      vi.mocked(isRateLimited).mockResolvedValue(true);
      const result = await syncWithToken('token');
      expect(result.success).toBe(false);
      expect(result.error).toContain('Too many requests');
    });

    it('should return error if token invalid', async () => {
      vi.mocked(isRateLimited).mockResolvedValue(false);
      vi.mocked(getUuidByShareToken).mockResolvedValue(null);
      const result = await syncWithToken('invalid');
      expect(result.success).toBe(false);
      expect(result.error).toBe('invalid_token');
    });

    it('should set session cookie if token is valid', async () => {
      vi.mocked(isRateLimited).mockResolvedValue(false);
      vi.mocked(getUuidByShareToken).mockResolvedValue('target-uuid');
      vi.mocked(createSessionToken).mockResolvedValue('session-token');
      const cookieStore = mockCookieStore();
      vi.mocked(cookies).mockResolvedValue(cookieStore as any);

      const result = await syncWithToken('valid-token');

      expect(result.success).toBe(true);
      expect(deleteShareToken).toHaveBeenCalledWith('valid-token');
      expect(cookieStore.delete).toHaveBeenCalledWith(SESSION_COOKIE_NAME);
      expect(cookieStore.set).toHaveBeenCalledWith(expect.any(String), 'session-token', expect.any(Object));
    });

    it('should fail on subsequent reuse of the same token', async () => {
      vi.mocked(isRateLimited).mockResolvedValue(false);

      // Track active tokens in an in-memory simulated set for the mock
      const activeTokens = new Set(['valid-token']);
      vi.mocked(getUuidByShareToken).mockImplementation(async (token) => {
        return activeTokens.has(token) ? 'target-uuid' : null;
      });
      vi.mocked(deleteShareToken).mockImplementation(async (token) => {
        activeTokens.delete(token);
      });

      vi.mocked(createSessionToken).mockResolvedValue('session-token');
      const cookieStore = mockCookieStore();
      vi.mocked(cookies).mockResolvedValue(cookieStore as any);

      // First sync attempt (should succeed and consume token)
      const result1 = await syncWithToken('valid-token');
      expect(result1.success).toBe(true);
      expect(deleteShareToken).toHaveBeenCalledWith('valid-token');

      // Second sync attempt with the same token (should fail since it was deleted)
      const result2 = await syncWithToken('valid-token');
      expect(result2.success).toBe(false);
      expect(result2.error).toBe('invalid_token');
    });
  });

  describe('initializeSession', () => {
    it('should skip if rate limited', async () => {
      vi.mocked(isRateLimited).mockResolvedValue(true);
      await expect(initializeSession()).resolves.toBe(false);
      expect(getSessionUuid).not.toHaveBeenCalled();
    });

    it('should return early if uuid exists', async () => {
      vi.mocked(isRateLimited).mockResolvedValue(false);
      vi.mocked(getSessionUuid).mockResolvedValue('existing');
      const cookieStore = mockCookieStore();
      vi.mocked(cookies).mockResolvedValue(cookieStore as any);
      await expect(initializeSession()).resolves.toBe(true);
      expect(cookieStore.set).not.toHaveBeenCalled();
      expect(setFedCmSessionCookie).toHaveBeenCalledWith('existing');
    });

    it('should retry if UUID collision occurs and eventually succeed', async () => {
      vi.mocked(isRateLimited).mockResolvedValue(false);
      vi.mocked(getSessionUuid).mockResolvedValue(null);
      // Collide 3 times, then succeed
      vi.mocked(getAssociations)
        .mockResolvedValueOnce([{ did: 'did:1' } as unknown as AssociationWithProfile])
        .mockResolvedValueOnce([{ did: 'did:2' } as unknown as AssociationWithProfile])
        .mockResolvedValueOnce([{ did: 'did:3' } as unknown as AssociationWithProfile])
        .mockResolvedValueOnce([]);
      
      const cookieStore = mockCookieStore();
      vi.mocked(cookies).mockResolvedValue(cookieStore as any);

      await initializeSession();

      expect(getAssociations).toHaveBeenCalledTimes(4);
      expect(cookieStore.delete).toHaveBeenCalledWith(SESSION_COOKIE_NAME);
      expect(cookieStore.set).toHaveBeenCalled();
    });

    it('should set a new session cookie if none exists', async () => {
      vi.mocked(isRateLimited).mockResolvedValue(false);
      vi.mocked(getSessionUuid).mockResolvedValue(null);
      vi.mocked(getAssociations).mockResolvedValue([]);
      vi.mocked(createSessionToken).mockResolvedValue('new-token');
      const cookieStore = mockCookieStore();
      vi.mocked(cookies).mockResolvedValue(cookieStore as any);

      await expect(initializeSession()).resolves.toBe(true);

      expect(cookieStore.delete).toHaveBeenCalledWith(SESSION_COOKIE_NAME);
      expect(cookieStore.set).toHaveBeenCalledWith(SESSION_COOKIE_NAME, 'new-token', expect.any(Object));
    });

    it('should eventually stop retrying in initializeSession if collision continues', async () => {
      vi.mocked(isRateLimited).mockResolvedValue(false);
      vi.mocked(getSessionUuid).mockResolvedValue(null);
      // Always return associations (collision)
      vi.mocked(getAssociations).mockResolvedValue([{ did: 'did:1' } as unknown as AssociationWithProfile]);
      
      const cookieStore = mockCookieStore();
      vi.mocked(cookies).mockResolvedValue(cookieStore as any);

      await initializeSession();

      // Should have attempted 5 times in the while loop (attempts 0 to 4)
      expect(getAssociations).toHaveBeenCalledTimes(5);
      expect(cookieStore.delete).toHaveBeenCalledWith(SESSION_COOKIE_NAME);
      expect(cookieStore.set).toHaveBeenCalled();
    });
  });

  describe('removeAssociation', () => {
    it('should call deleteAssociation', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      await removeAssociation(mockDid);
      expect(deleteAssociation).toHaveBeenCalledWith(mockUuid, mockDid);
    });

    it('disables Express Pass when removing the targeted handle', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(getSessionAssociationsAndSettings).mockResolvedValue({
        associations: [
          { did: mockDid, handle: 'user1.test' } as unknown as AssociationWithProfile,
          { did: 'did:plc:other', handle: 'user2.test' } as unknown as AssociationWithProfile,
        ],
        expressLogin: true,
        expressTargetDid: mockDid,
        expressDelay: 'long',
      });

      await removeAssociation(mockDid);

      expect(deleteAssociation).toHaveBeenCalledWith(mockUuid, mockDid);
      expect(updateExpressLoginSetting).toHaveBeenCalledWith(mockUuid, false, {
        expressTargetDid: null,
        expressDelay: 'long',
      });
    });

    it('should skip if no session', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(null);
      await expect(removeAssociation(mockDid)).resolves.toBe(false);
      expect(deleteAssociation).not.toHaveBeenCalled();
    });

    it('returns false for invalid DID format', async () => {
      await expect(removeAssociation('not-a-did')).resolves.toBe(false);
      expect(deleteAssociation).not.toHaveBeenCalled();
    });

    it('disables Express Pass when removing the last remaining handle', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(getSessionAssociationsAndSettings).mockResolvedValue({
        associations: [{ did: mockDid, handle: 'only.test' } as unknown as AssociationWithProfile],
        expressLogin: true,
        expressTargetDid: null,
        expressDelay: 'normal',
      });

      await expect(removeAssociation(mockDid)).resolves.toBe(true);
      expect(updateExpressLoginSetting).toHaveBeenCalledWith(mockUuid, false, {
        expressTargetDid: null,
        expressDelay: 'normal',
      });
    });
  });

  describe('Utility Functions', () => {
    it('resolveHandle should call resolveIdentity', async () => {
      const mockDid = 'did:plc:mock';
      vi.mocked(resolveIdentity).mockResolvedValue({ did: mockDid, handle: 'h', pdsUrl: 'p' } as any);
      const result = await resolveHandle(mockDid);
      expect(result).toEqual({ did: mockDid, handle: 'h', pdsUrl: 'p' });
      expect(resolveIdentity).toHaveBeenCalledWith(mockDid);
    });

    it('resolveActorDid should resolve handles for OAuth start', async () => {
      vi.mocked(resolveIdentity).mockResolvedValue({ did: mockDid, handle: mockHandle, pdsUrl: 'p' } as any);
      const result = await resolveActorDid(mockHandle);
      expect(result).toEqual({ did: mockDid });
      expect(resolveIdentity).toHaveBeenCalledWith(mockHandle);
    });

    it('resolveActorDid should reject malformed identifiers', async () => {
      const result = await resolveActorDid('not a handle');
      expect(result).toEqual({ did: null });
      expect(resolveIdentity).not.toHaveBeenCalled();
    });

    it('resolveDidDoc should call resolveDidDocument', async () => {
      const mockDid = 'did:plc:mock';
      vi.mocked(resolveDidDocument).mockResolvedValue({ id: mockDid } as any);
      const result = await resolveDidDoc(mockDid);
      expect(result).toEqual({ id: mockDid });
      expect(resolveDidDocument).toHaveBeenCalledWith(mockDid);
    });


    it('getVerificationStatus should return status from DB', async () => {
      vi.mocked(resolveIdentity).mockResolvedValue({ handle: mockHandle } as any);
      vi.mocked(getVerifiedDomainFromDb).mockResolvedValue({ status: 'approved' } as any);
      const result = await getVerificationStatus(mockDid);
      expect(result).toEqual({ status: 'approved' });
    });

    it('getVerificationStatus should return null if identity not found', async () => {
      vi.mocked(resolveIdentity).mockResolvedValue(null);
      const result = await getVerificationStatus(mockDid);
      expect(result).toBeNull();
    });

    it('getVerifiedDomains should call getVerifiedDomainsByDid', async () => {
      vi.mocked(getVerifiedDomainsByDid).mockResolvedValue([{ domain: 'd' } as any]);
      const result = await getVerifiedDomains(mockDid);
      expect(result).toEqual([{ domain: 'd' }]);
      expect(getVerifiedDomainsByDid).toHaveBeenCalledWith(mockDid);
    });
  });

  describe('updateExpressLoginAction', () => {
    it('returns false when rate limited', async () => {
      vi.mocked(isRateLimited).mockResolvedValue(true);
      await expect(updateExpressLoginAction({ enabled: true })).resolves.toBe(false);
      expect(updateExpressLoginSetting).not.toHaveBeenCalled();
    });

    it('returns false when there is no active session', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(null);
      await expect(updateExpressLoginAction({ enabled: true })).resolves.toBe(false);
      expect(updateExpressLoginSetting).not.toHaveBeenCalled();
    });

    it('rejects unknown targetDid not belonging to the session', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(getAssociations).mockResolvedValue([
        { did: 'did:plc:one', handle: 'one.test' } as unknown as AssociationWithProfile,
      ]);

      await expect(
        updateExpressLoginAction({ enabled: true, targetDid: 'did:plc:other', delay: 'long' }),
      ).resolves.toBe(false);
      expect(updateExpressLoginSetting).not.toHaveBeenCalled();
    });

    it('saves expressLogin setting, target DID, and delay, and revalidates pages', async () => {
      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(getAssociations).mockResolvedValue([
        { did: 'did:plc:one', handle: 'one.test' } as unknown as AssociationWithProfile,
        { did: 'did:plc:two', handle: 'two.test' } as unknown as AssociationWithProfile,
      ]);

      await expect(
        updateExpressLoginAction({ enabled: true, targetDid: 'did:plc:two', delay: 'long' }),
      ).resolves.toBe(true);
      expect(updateExpressLoginSetting).toHaveBeenCalledWith(mockUuid, true, {
        expressTargetDid: 'did:plc:two',
        expressDelay: 'long',
      });
      expect(revalidatePath).toHaveBeenCalledWith('/[locale]/handles', 'page');
      expect(revalidatePath).toHaveBeenCalledWith('/[locale]/authentication', 'page');
    });

    it('accepts boolean shorthand and rejects invalid delay or malformed targetDid', async () => {
      await expect(updateExpressLoginAction({ enabled: true, delay: 'invalid' as any })).resolves.toBe(false);
      await expect(updateExpressLoginAction({ enabled: true, targetDid: 'bad-did' })).resolves.toBe(false);

      vi.mocked(getSessionUuid).mockResolvedValue(mockUuid);
      vi.mocked(getAssociations).mockResolvedValue([
        { did: 'did:plc:one', handle: 'one.test' } as unknown as AssociationWithProfile,
      ]);

      await expect(updateExpressLoginAction(true)).resolves.toBe(true);
      expect(updateExpressLoginSetting).toHaveBeenCalledWith(mockUuid, true, {
        expressTargetDid: 'did:plc:one',
        expressDelay: 'normal',
      });
    });
  });
});
