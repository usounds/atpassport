import { describe, it, expect, vi, beforeEach } from 'vitest';
import { 
  addAssociation, 
  getAssociations, 
  getSessionAssociationsAndSettings,
  updateAssociation, 
  updateExpressLoginSetting,
  deleteAssociation, 
  swapPositions,
  touchSession,
  touchSessionSafely,
  SESSION_SETTINGS_SORT_KEY,
  type IdentityAssociation 
} from '../models';
import { db } from '../db';
import { PutCommand, QueryCommand, UpdateCommand, DeleteCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';

// Mock DynamoDB client
vi.mock('../db', () => ({
  db: {
    send: vi.fn(),
  },
  SESSION_TABLE_NAME: 'test-table',
}));

describe('Models Library (IdentityAssociation)', () => {
  const mockUuid = 'test-uuid';
  const mockDid = 'did:plc:123';
  const mockHandle = 'test.bsky.social';
  const mockPds = 'https://pds.example.com';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getAssociations', () => {
    it('should return sorted associations', async () => {
      const mockItems = [
        { uuid: mockUuid, did: 'did:1', handle: 'h1.test' as any, sortOrder: 1, createdAt: '2024-01-01T00:00:00Z' },
        { uuid: mockUuid, did: 'did:2', handle: 'h2.test' as any, sortOrder: 0, createdAt: '2024-01-02T00:00:00Z' },
      ];
      vi.mocked(db.send).mockResolvedValue({ Items: mockItems });

      const result = await getAssociations(mockUuid);

      expect(result).toHaveLength(2);
      expect(result[0].handle).toBe('h2.test'); // sortOrder 0 comes first
      expect(result[1].handle).toBe('h1.test'); // sortOrder 1 comes second
      expect(db.send).toHaveBeenCalledWith(expect.any(QueryCommand));
    });

    it('should sort items by createdAt if sortOrder is identical or missing', async () => {
      const mockItems = [
        { uuid: mockUuid, did: 'did:1', handle: 'h1.test' as any, createdAt: '2024-01-02T00:00:00Z' },
        { uuid: mockUuid, did: 'did:2', handle: 'h2.test' as any, sortOrder: 0, createdAt: '2024-01-01T00:00:00Z' },
        { uuid: mockUuid, did: 'did:3', handle: 'h3.test' as any, createdAt: '2024-01-03T00:00:00Z' },
      ];
      vi.mocked(db.send).mockResolvedValue({ Items: mockItems });

      const result = await getAssociations(mockUuid);

      expect(result).toHaveLength(3);
      expect(result[0].handle).toBe('h2.test'); // sortOrder 0
      expect(result[1].handle).toBe('h1.test'); // sortOrder missing (Infinity), then createdAt
      expect(result[2].handle).toBe('h3.test'); // sortOrder missing (Infinity), then createdAt
    });

    it('should return empty array if no items found', async () => {
      vi.mocked(db.send).mockResolvedValue({ Items: [] });
      const result = await getAssociations(mockUuid);
      expect(result).toEqual([]);
    });

    it('excludes the session settings record from getAssociations', async () => {
      vi.mocked(db.send).mockResolvedValue({
        Items: [
          { uuid: mockUuid, did: SESSION_SETTINGS_SORT_KEY, expressLogin: true },
          { uuid: mockUuid, did: 'did:1', handle: 'h1.test' as any, sortOrder: 0, createdAt: '2024-01-01T00:00:00Z' },
        ],
      });

      const result = await getAssociations(mockUuid);
      expect(result).toHaveLength(1);
      expect(result[0].did).toBe('did:1');
    });

    it('uses consistent reads when requested for authentication-critical association lookups', async () => {
      vi.mocked(db.send).mockResolvedValue({
        Items: [
          { uuid: mockUuid, did: 'did:1', handle: 'h1.test' as any, sortOrder: 0, createdAt: '2024-01-01T00:00:00Z' },
        ],
      });

      await getAssociations(mockUuid, true);

      const query = vi.mocked(db.send).mock.calls[0][0] as QueryCommand;
      expect(query.input.ConsistentRead).toBe(true);
    });

    it('follows query pagination for sessions with many internal records', async () => {
      vi.mocked(db.send)
        .mockResolvedValueOnce({
          Items: [{ uuid: mockUuid, did: 'did:token-only', recordType: 'boarding_token' }],
          LastEvaluatedKey: { uuid: mockUuid, did: 'did:token-only' },
        })
        .mockResolvedValueOnce({
          Items: [
            { uuid: mockUuid, did: 'did:1', handle: 'h1.test' as any, sortOrder: 0, createdAt: '2024-01-01T00:00:00Z' },
          ],
        });

      const result = await getAssociations(mockUuid);

      expect(result.map((item) => item.did)).toEqual(['did:1']);
      const queryCalls = vi.mocked(db.send).mock.calls.filter(call => call[0] instanceof QueryCommand);
      expect(queryCalls).toHaveLength(2);
      expect((queryCalls[1][0] as QueryCommand).input.ExclusiveStartKey).toEqual({
        uuid: mockUuid,
        did: 'did:token-only',
      });
    });

    it('excludes app confirmations and one-time boarding tokens from associations', async () => {
      vi.mocked(db.send).mockResolvedValue({
        Items: [
          { uuid: mockUuid, did: '__app_confirmation__:abc', recordType: 'app_confirmation', appOrigin: 'https://app.example' },
          { uuid: mockUuid, did: '__boarding_token__:def', recordType: 'boarding_token', targetDid: 'did:1' },
          { uuid: mockUuid, did: 'did:1', handle: 'h1.test' as any, createdAt: '2024-01-01' },
        ],
      });

      const result = await getAssociations(mockUuid);
      expect(result.map((item) => item.did)).toEqual(['did:1']);
    });
  });

  describe('getSessionAssociationsAndSettings & updateExpressLoginSetting', () => {
    it('returns sorted handles, expressLogin, target DID, and delay in one query', async () => {
      vi.mocked(db.send).mockResolvedValue({
        Items: [
          {
            uuid: mockUuid,
            did: SESSION_SETTINGS_SORT_KEY,
            expressLogin: true,
            expressTargetDid: 'did:1',
            expressDelay: 'long',
          },
          { uuid: mockUuid, did: 'did:1', handle: 'h1.test' as any, sortOrder: 1, createdAt: '2024-01-01T00:00:00Z' },
          { uuid: mockUuid, did: 'did:2', handle: 'h2.test' as any, sortOrder: 0, createdAt: '2024-01-02T00:00:00Z' },
        ],
      });

      const result = await getSessionAssociationsAndSettings(mockUuid);
      expect(result.expressLogin).toBe(true);
      expect(result.expressTargetDid).toBe('did:1');
      expect(result.expressDelay).toBe('long');
      expect(result.associations.map((a) => a.did)).toEqual(['did:2', 'did:1']);
    });

    it('drops stale expressTargetDid when it no longer matches a registered handle', async () => {
      vi.mocked(db.send).mockResolvedValue({
        Items: [
          {
            uuid: mockUuid,
            did: SESSION_SETTINGS_SORT_KEY,
            expressLogin: true,
            expressTargetDid: 'did:deleted',
          },
          { uuid: mockUuid, did: 'did:1', handle: 'h1.test' as any, sortOrder: 0, createdAt: '2024-01-01T00:00:00Z' },
        ],
      });

      const result = await getSessionAssociationsAndSettings(mockUuid);
      expect(result.expressTargetDid).toBeNull();
      expect(result.expressDelay).toBe('normal');
    });

    it('defaults settings when settings record is absent', async () => {
      vi.mocked(db.send).mockResolvedValue({ Items: [] });
      const result = await getSessionAssociationsAndSettings(mockUuid);
      expect(result).toEqual({
        associations: [],
        expressLogin: false,
        expressTargetDid: null,
        expressDelay: 'normal',
      });
    });

    it('stores expressLogin setting with target DID, delay, and TTL using PutCommand', async () => {
      vi.mocked(db.send).mockResolvedValue({});
      await updateExpressLoginSetting(mockUuid, true, {
        expressTargetDid: 'did:plc:target',
        expressDelay: 'long',
      });
      expect(db.send).toHaveBeenCalledWith(expect.any(PutCommand));
      const putCall = vi.mocked(db.send).mock.calls[0][0] as PutCommand;
      expect(putCall.input.Item).toMatchObject({
        uuid: mockUuid,
        did: SESSION_SETTINGS_SORT_KEY,
        expressLogin: true,
        expressTargetDid: 'did:plc:target',
        expressDelay: 'long',
      });
      expect(typeof putCall.input.Item?.expiresAt).toBe('number');
    });
  });

  describe('addAssociation', () => {
    it('should add a new association and make it primary if it is the first one', async () => {
      vi.mocked(db.send).mockResolvedValueOnce({ Items: [] }); // For initial getAssociations call
      vi.mocked(db.send).mockResolvedValueOnce({}); // For PutCommand

      const result = await addAssociation(mockUuid, mockDid, mockHandle as any, mockPds);

      expect(result.uuid).toBe(mockUuid);
      expect(result.isPrimary).toBe(true);
      expect(result.sortOrder).toBe(0);
      expect(db.send).toHaveBeenCalledWith(expect.any(PutCommand));
    });

    it('should not make primary if not the first one and calculate sortOrder correctly', async () => {
      const existingItems = [
        { uuid: mockUuid, did: 'did:1', handle: 'h1', sortOrder: 5 },
        { uuid: mockUuid, did: 'did:2', handle: 'h2' }, // sortOrder missing, should use 0
      ];
      vi.mocked(db.send).mockResolvedValueOnce({ Items: existingItems });
      vi.mocked(db.send).mockResolvedValueOnce({});

      const result = await addAssociation(mockUuid, 'did:new', 'new.h' as any, 'pds');

      expect(result.isPrimary).toBe(false);
      expect(result.sortOrder).toBe(6); // max(5, 0) + 1
    });
  });

  describe('updateAssociation', () => {
    it('should call UpdateCommand with correct parameters', async () => {
      vi.mocked(db.send).mockResolvedValue({});
      await updateAssociation(mockUuid, mockDid, { handle: 'new.handle' as any });
      expect(db.send).toHaveBeenCalledWith(expect.any(UpdateCommand));
    });

    it('should not call UpdateCommand if no valid fields provided', async () => {
      await updateAssociation(mockUuid, mockDid, { uuid: 'new-uuid' } as Partial<IdentityAssociation>);
      expect(db.send).not.toHaveBeenCalled();
    });
  });

  describe('touchSession', () => {
    it('should update expiresAt for all associations', async () => {
      const mockItems = [
        { uuid: mockUuid, did: 'did:1', handle: 'h1' },
        { uuid: mockUuid, did: 'did:2', handle: 'h2' },
      ];
      vi.mocked(db.send).mockResolvedValueOnce({ Items: mockItems });
      vi.mocked(db.send).mockResolvedValue({}); // For updates

      await touchSession(mockUuid);

      expect(db.send).toHaveBeenCalledWith(expect.any(QueryCommand));
      // Two updates should be called
      const updateCalls = vi.mocked(db.send).mock.calls.filter(call => call[0] instanceof UpdateCommand);
      expect(updateCalls).toHaveLength(2);
    });

    it('skips handles extended within the last day and uses preloaded items', async () => {
      const now = Math.floor(Date.now() / 1000);
      const year = 60 * 60 * 24 * 365;
      vi.mocked(db.send).mockResolvedValue({});
      const base = { uuid: mockUuid, pdsUrl: 'https://pds.example', createdAt: '2026-01-01T00:00:00Z' };
      const items: IdentityAssociation[] = [
        { ...base, did: 'did:fresh', handle: 'h1.bsky.social', expiresAt: now + year - 60 },
        { ...base, did: 'did:stale', handle: 'h2.bsky.social', expiresAt: now + year - 60 * 60 * 48 },
      ];
      await touchSession(mockUuid, items);

      expect(db.send).not.toHaveBeenCalledWith(expect.any(QueryCommand));
      const updateCalls = vi.mocked(db.send).mock.calls.filter(call => call[0] instanceof UpdateCommand);
      expect(updateCalls).toHaveLength(1);
      expect((updateCalls[0][0] as UpdateCommand).input.Key).toEqual({ uuid: mockUuid, did: 'did:stale' });
    });

    it('extends confirmations but never extends one-time boarding tokens', async () => {
      const now = Math.floor(Date.now() / 1000);
      const year = 60 * 60 * 24 * 365;
      const mockItems = [
        { uuid: mockUuid, did: 'did:1', handle: 'h1' },
        {
          uuid: mockUuid,
          did: '__app_confirmation__:abc',
          recordType: 'app_confirmation',
          expiresAt: now + year - 60 * 60 * 48,
        },
        { uuid: mockUuid, did: '__boarding_token__:def', recordType: 'boarding_token' },
      ];
      vi.mocked(db.send).mockResolvedValueOnce({ Items: mockItems });
      vi.mocked(db.send).mockResolvedValue({});

      await touchSession(mockUuid);

      const updateCalls = vi.mocked(db.send).mock.calls.filter(call => call[0] instanceof UpdateCommand);
      expect(updateCalls.map(([command]) => (command as UpdateCommand).input.Key?.did)).toEqual([
        'did:1',
        '__app_confirmation__:abc',
      ]);
      const confirmationUpdate = updateCalls[1][0] as UpdateCommand;
      expect(confirmationUpdate.input.ConditionExpression).toContain('attribute_exists(did)');
      expect(confirmationUpdate.input.ConditionExpression).toContain('expiresAt > :renewAfter');
      expect((confirmationUpdate.input.ExpressionAttributeValues as Record<string, unknown>)[':renewAfter'])
        .toBeGreaterThan(now);
    });

    it('does not revive expired or near-expiry app confirmations', async () => {
      const now = Math.floor(Date.now() / 1000);
      const mockItems = [
        { uuid: mockUuid, did: 'did:1', handle: 'h1' },
        {
          uuid: mockUuid,
          did: '__app_confirmation__:expired',
          recordType: 'app_confirmation',
          expiresAt: now - 60,
        },
        {
          uuid: mockUuid,
          did: '__app_confirmation__:near-expiry',
          recordType: 'app_confirmation',
          expiresAt: now + 60,
        },
      ];
      vi.mocked(db.send).mockResolvedValueOnce({ Items: mockItems });
      vi.mocked(db.send).mockResolvedValue({});

      await touchSession(mockUuid);

      const updateCalls = vi.mocked(db.send).mock.calls.filter(call => call[0] instanceof UpdateCommand);
      expect(updateCalls.map(([command]) => (command as UpdateCommand).input.Key?.did)).toEqual(['did:1']);
    });

    it('ignores a confirmation that expires before the conditional update runs', async () => {
      const now = Math.floor(Date.now() / 1000);
      const year = 60 * 60 * 24 * 365;
      const mockItems = [
        {
          uuid: mockUuid,
          did: '__app_confirmation__:racing',
          recordType: 'app_confirmation',
          expiresAt: now + year - 60 * 60 * 48,
        },
      ];
      vi.mocked(db.send)
        .mockResolvedValueOnce({ Items: mockItems })
        .mockRejectedValueOnce(Object.assign(new Error('expired'), { name: 'ConditionalCheckFailedException' }));

      await expect(touchSession(mockUuid)).resolves.toBeUndefined();
    });

    it('touchSessionSafely swallows write errors', async () => {
      vi.mocked(db.send).mockRejectedValue(new Error('dynamo down'));
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await expect(touchSessionSafely(mockUuid)).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });

    it('should handle touchSession with no associations', async () => {
      vi.mocked(db.send).mockResolvedValueOnce({ Items: [] });
      await touchSession(mockUuid);
      const updateCalls = vi.mocked(db.send).mock.calls.filter(call => call[0] instanceof UpdateCommand);
      expect(updateCalls).toHaveLength(0);
    });
  });

  describe('deleteAssociation', () => {
    it('should call DeleteCommand', async () => {
      vi.mocked(db.send).mockResolvedValue({});
      await deleteAssociation(mockUuid, mockDid);
      expect(db.send).toHaveBeenCalledWith(expect.any(DeleteCommand));
    });
  });

  describe('swapPositions', () => {
    it('sends TransactWriteCommand using existing sortOrder values', async () => {
      vi.mocked(db.send).mockResolvedValue({});
      const first = { uuid: mockUuid, did: 'did:1', handle: 'h1.test' as any, pdsUrl: mockPds, createdAt: '2026-01-01T00:00:00Z', sortOrder: 0 };
      const second = { uuid: mockUuid, did: 'did:2', handle: 'h2.test' as any, pdsUrl: mockPds, createdAt: '2026-01-01T00:00:00Z', sortOrder: 1 };

      await swapPositions(mockUuid, first, second, 0);

      expect(db.send).toHaveBeenCalledWith(expect.any(TransactWriteCommand));
      const cmd = vi.mocked(db.send).mock.calls[0][0] as TransactWriteCommand;
      expect(cmd.input.TransactItems).toHaveLength(2);
      expect(cmd.input.TransactItems![0].Update?.ConditionExpression).toBe('sortOrder = :current');
      expect(cmd.input.TransactItems![0].Update?.ExpressionAttributeValues).toEqual({ ':next': 1, ':current': 0 });
      expect(cmd.input.TransactItems![1].Update?.ExpressionAttributeValues).toEqual({ ':next': 0, ':current': 1 });
    });

    it('uses attribute_not_exists(sortOrder) and fallback index positions when sortOrder is nullish', async () => {
      vi.mocked(db.send).mockResolvedValue({});
      const first = { uuid: mockUuid, did: 'did:1', handle: 'h1.test' as any, pdsUrl: mockPds, createdAt: '2026-01-01T00:00:00Z' };
      const second = { uuid: mockUuid, did: 'did:2', handle: 'h2.test' as any, pdsUrl: mockPds, createdAt: '2026-01-01T00:00:00Z' };

      await swapPositions(mockUuid, first, second, 2);

      const cmd = vi.mocked(db.send).mock.calls[0][0] as TransactWriteCommand;
      expect(cmd.input.TransactItems![0].Update?.ConditionExpression).toBe('attribute_exists(did) AND attribute_not_exists(sortOrder)');
      expect(cmd.input.TransactItems![0].Update?.ExpressionAttributeValues).toEqual({ ':next': 3 });
      expect(cmd.input.TransactItems![1].Update?.ExpressionAttributeValues).toEqual({ ':next': 2 });
    });
  });
});
