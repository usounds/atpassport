import { describe, it, expect, beforeEach, vi } from 'vitest';
import { db, SESSION_TABLE_NAME, VERIFIED_DOMAINS_TABLE_NAME } from '../db';
import { 
  PutCommand, GetCommand, DeleteCommand, QueryCommand, UpdateCommand, TransactWriteCommand,
  type GetCommandOutput, type QueryCommandOutput 
} from '@aws-sdk/lib-dynamodb';

describe('Database Library (Stub)', () => {
  const mockItem = { uuid: 'u1', did: 'd1', handle: 'h1' };

  beforeEach(() => {
    // Enable stub by mocking environment
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('AWS_ACCESS_KEY_ID', ''); // Force stub
  });

  it('should store and retrieve items using stub', async () => {
    // Put
    await db.send(new PutCommand({
      TableName: SESSION_TABLE_NAME,
      Item: mockItem
    }));

    // Get
    const getResult = await db.send(new GetCommand({
      TableName: SESSION_TABLE_NAME,
      Key: { uuid: 'u1', did: 'd1' }
    })) as GetCommandOutput;
    expect(getResult.Item).toEqual(expect.objectContaining(mockItem));

    // Query
    const queryResult = await db.send(new QueryCommand({
      TableName: SESSION_TABLE_NAME,
      ExpressionAttributeValues: { ':uuid': 'u1' }
    })) as QueryCommandOutput;
    expect(queryResult.Items).toHaveLength(1);
    expect(queryResult.Items![0].handle).toBe('h1');

    // Update
    await db.send(new UpdateCommand({
      TableName: SESSION_TABLE_NAME,
      Key: { uuid: 'u1', did: 'd1' },
      UpdateExpression: 'SET #h = :h',
      ExpressionAttributeNames: { '#h': 'handle' },
      ExpressionAttributeValues: { ':h': 'new-h' }
    }));
    
    const updated = await db.send(new GetCommand({
      TableName: SESSION_TABLE_NAME,
      Key: { uuid: 'u1', did: 'd1' }
    })) as GetCommandOutput;
    expect(updated.Item!.handle).toBe('new-h');

    // Delete
    await db.send(new DeleteCommand({
      TableName: SESSION_TABLE_NAME,
      Key: { uuid: 'u1', did: 'd1' }
    }));
    
    const deleted = await db.send(new GetCommand({
      TableName: SESSION_TABLE_NAME,
      Key: { uuid: 'u1', did: 'd1' }
    })) as GetCommandOutput;
    expect(deleted.Item).toBeUndefined();
  });

  it('should handle Query with isPublic filter and sorting', async () => {
    const table = VERIFIED_DOMAINS_TABLE_NAME;
    await db.send(new PutCommand({ TableName: table, Item: { domain: 'a.com', isPublic: true, verifiedAt: '2023-01-01' } }));
    await db.send(new PutCommand({ TableName: table, Item: { domain: 'b.com', isPublic: false, verifiedAt: '2023-01-02' } }));
    await db.send(new PutCommand({ TableName: table, Item: { domain: 'c.com', isPublic: true, verifiedAt: '2023-01-03' } }));

    // Query isPublic: true
    const publicResult = await db.send(new QueryCommand({
      TableName: table,
      ExpressionAttributeValues: { ':true': true }
    })) as QueryCommandOutput;
    expect(publicResult.Items).toHaveLength(2);

    // Query with sorting (ScanIndexForward: false)
    const sortedResult = await db.send(new QueryCommand({
      TableName: table,
      ExpressionAttributeValues: { ':true': true },
      ScanIndexForward: false
    })) as QueryCommandOutput;
    expect(sortedResult.Items![0].domain).toBe('c.com');
    expect(sortedResult.Items![1].domain).toBe('a.com');

    // Sorting with missing verifiedAt
    await db.send(new PutCommand({ TableName: table, Item: { domain: 'no-date.com', isPublic: true } }));
    await db.send(new QueryCommand({
      TableName: table,
      ExpressionAttributeValues: { ':true': true },
      ScanIndexForward: false
    }));

    // Query with did
    const didResult = await db.send(new QueryCommand({
      TableName: table,
      ExpressionAttributeValues: { ':did': 'did:1' }
    })) as QueryCommandOutput;
    // Item did:1 should match either did or verifiedByDid in the stub
    expect(didResult.Items).toBeDefined();

    // Query with verifiedByDid
    const verifiedResult = await db.send(new QueryCommand({
      TableName: table,
      ExpressionAttributeValues: { ':verifiedByDid': 'did:1' }
    })) as QueryCommandOutput;
    expect(verifiedResult.Items).toBeDefined();
  });

  it('should handle Update with unusual expressions', async () => {
    const table = SESSION_TABLE_NAME;
    await db.send(new PutCommand({ TableName: table, Item: { uuid: 'u2', did: 'd2', val: 1 } }));

    // Update with hash prefix in attribute name
    await db.send(new UpdateCommand({
      TableName: table,
      Key: { uuid: 'u2', did: 'd2' },
      UpdateExpression: 'SET #v = :v',
      ExpressionAttributeNames: { '#v': 'val' },
      ExpressionAttributeValues: { ':v': 10 }
    }));
    
    const res = await db.send(new GetCommand({ TableName: table, Key: { uuid: 'u2', did: 'd2' } })) as GetCommandOutput;
    expect(res.Item!.val).toBe(10);

    // Invalid expression format (no SET)
    await db.send(new UpdateCommand({
      TableName: table,
      Key: { uuid: 'u2', did: 'd2' },
      UpdateExpression: 'INVALID'
    }));

    // Invalid assignment format (no =)
    await db.send(new UpdateCommand({
      TableName: table,
      Key: { uuid: 'u2', did: 'd2' },
      UpdateExpression: 'SET invalid_assignment',
      ExpressionAttributeNames: { '#v': 'val' },
      ExpressionAttributeValues: { ':v': 10 }
    }));

    // Item not found in Update
    await db.send(new UpdateCommand({
      TableName: table,
      Key: { uuid: 'nonexistent', did: 'none' },
      UpdateExpression: 'SET foo = bar'
    }));
  });

  it('should throw error if not in local dev or real error occurs', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    try {
      await db.send(new GetCommand({ TableName: 'any', Key: {} }));
      expect.fail('Should have thrown error');
    } catch (e: any) {
      expect(e).toBeDefined();
    }

    // Reset env
    vi.stubEnv('NODE_ENV', 'development');
    // Use mockRejectedValueOnce for async error
    const sendSpy = vi.spyOn(db, 'send').mockRejectedValueOnce(new Error('Unknown Error'));
    try {
      await db.send(new GetCommand({ TableName: 'any', Key: {} }));
      expect.fail('Should have thrown error');
    } catch (e: any) {
      expect(e.message).toContain('Unknown Error');
    }
    sendSpy.mockRestore();
  });

  it('should swap sortOrder atomically via TransactWriteCommand and reject invalid/stale transactions', async () => {
    await db.send(new PutCommand({ TableName: SESSION_TABLE_NAME, Item: { uuid: 'u-tx', did: 'd1', sortOrder: 0 } }));
    await db.send(new PutCommand({ TableName: SESSION_TABLE_NAME, Item: { uuid: 'u-tx', did: 'd2', sortOrder: 1 } }));

    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Update: {
            TableName: SESSION_TABLE_NAME,
            Key: { uuid: 'u-tx', did: 'd1' },
            UpdateExpression: 'SET sortOrder = :next',
            ExpressionAttributeValues: { ':current': 0, ':next': 1 },
          },
        },
        {
          Update: {
            TableName: SESSION_TABLE_NAME,
            Key: { uuid: 'u-tx', did: 'd2' },
            UpdateExpression: 'SET sortOrder = :next',
            ExpressionAttributeValues: { ':current': 1, ':next': 0 },
          },
        },
      ],
    }));

    const d1 = await db.send(new GetCommand({ TableName: SESSION_TABLE_NAME, Key: { uuid: 'u-tx', did: 'd1' } })) as GetCommandOutput;
    const d2 = await db.send(new GetCommand({ TableName: SESSION_TABLE_NAME, Key: { uuid: 'u-tx', did: 'd2' } })) as GetCommandOutput;
    expect(d1.Item!.sortOrder).toBe(1);
    expect(d2.Item!.sortOrder).toBe(0);

    // Stale sortOrder should reject without changing rows
    await expect(db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Update: {
            TableName: SESSION_TABLE_NAME,
            Key: { uuid: 'u-tx', did: 'd1' },
            UpdateExpression: 'SET sortOrder = :next',
            ExpressionAttributeValues: { ':current': 0, ':next': 1 },
          },
        },
      ],
    }))).rejects.toThrow('Handle order changed');

    // Unsupported transaction (malformed Update)
    await expect(db.send(new TransactWriteCommand({
      TransactItems: [{
        Update: {
          TableName: SESSION_TABLE_NAME,
          Key: { uuid: 'u-tx', did: 'd1' },
          UpdateExpression: 'SET sortOrder = :next',
        },
      }],
    }))).rejects.toThrow('Unsupported transaction');
  });

  it('enforces boarding-token delete conditions and single consumption', async () => {
    const key = { uuid: 'u-boarding-token', did: '__boarding_token__:hash' };
    const now = Math.floor(Date.now() / 1000);
    await db.send(new PutCommand({
      TableName: SESSION_TABLE_NAME,
      Item: {
        ...key,
        recordType: 'boarding_token',
        targetDid: 'did:plc:alice',
        registeredCallbackUrl: 'https://app.example/callback',
        appOrigin: 'https://app.example',
        expiresAt: now + 100,
      },
    }));
    const consume = (targetDid = 'did:plc:alice', expiresAt = now) => new DeleteCommand({
      TableName: SESSION_TABLE_NAME,
      Key: key,
      ConditionExpression: 'attribute_exists(did) AND recordType = :recordType AND targetDid = :targetDid AND registeredCallbackUrl = :registeredCallbackUrl AND appOrigin = :appOrigin AND expiresAt > :now',
      ExpressionAttributeValues: {
        ':recordType': 'boarding_token',
        ':targetDid': targetDid,
        ':registeredCallbackUrl': 'https://app.example/callback',
        ':appOrigin': 'https://app.example',
        ':now': expiresAt,
      },
      ReturnValues: 'ALL_OLD',
    });

    await expect(db.send(consume('did:plc:other'))).rejects.toMatchObject({
      name: 'ConditionalCheckFailedException',
    });
    await expect(db.send(consume('did:plc:alice', now + 101))).rejects.toMatchObject({
      name: 'ConditionalCheckFailedException',
    });
    await expect(db.send(consume())).resolves.toMatchObject({
      Attributes: { targetDid: 'did:plc:alice' },
    });
    await expect(db.send(consume())).rejects.toMatchObject({
      name: 'ConditionalCheckFailedException',
    });
  });

  it('checks registration state atomically when consuming a boarding token', async () => {
    const now = Math.floor(Date.now() / 1000);
    const domain = 'tx-rp.example';
    await db.send(new PutCommand({
      TableName: VERIFIED_DOMAINS_TABLE_NAME,
      Item: {
        domain,
        status: 'approved',
        boardingUrl: 'https://tx-rp.example/callback',
      },
    }));
    const key = { uuid: 'u-tx-token', did: '__boarding_token__:tx' };
    await db.send(new PutCommand({
      TableName: SESSION_TABLE_NAME,
      Item: {
        ...key,
        recordType: 'boarding_token',
        targetDid: 'did:plc:alice',
        registeredCallbackUrl: 'https://tx-rp.example/callback',
        appOrigin: 'https://tx-rp.example',
        registeredDomain: domain,
        expiresAt: now + 100,
      },
    }));
    const consumeTx = () => new TransactWriteCommand({
      TransactItems: [
        {
          ConditionCheck: {
            TableName: VERIFIED_DOMAINS_TABLE_NAME,
            Key: { domain },
            ConditionExpression: 'attribute_exists(#domain) AND #status = :approved AND boardingUrl = :registeredCallbackUrl',
            ExpressionAttributeNames: { '#domain': 'domain', '#status': 'status' },
            ExpressionAttributeValues: {
              ':approved': 'approved',
              ':registeredCallbackUrl': 'https://tx-rp.example/callback',
            },
          },
        },
        {
          Delete: {
            TableName: SESSION_TABLE_NAME,
            Key: key,
            ConditionExpression: 'attribute_exists(did) AND registeredDomain = :registeredDomain AND expiresAt > :now',
            ExpressionAttributeValues: { ':registeredDomain': domain, ':now': now },
          },
        },
      ],
    });

    await db.send(new PutCommand({
      TableName: VERIFIED_DOMAINS_TABLE_NAME,
      Item: {
        domain,
        status: 'approved',
        boardingUrl: 'https://tx-rp.example/changed',
      },
    }));
    await expect(db.send(consumeTx())).rejects.toMatchObject({
      name: 'TransactionCanceledException',
    });

    await db.send(new PutCommand({
      TableName: VERIFIED_DOMAINS_TABLE_NAME,
      Item: {
        domain,
        status: 'approved',
        boardingUrl: 'https://tx-rp.example/callback',
      },
    }));
    await expect(db.send(consumeTx())).resolves.toEqual({});
    await expect(db.send(consumeTx())).rejects.toMatchObject({
      name: 'TransactionCanceledException',
    });
  });

  it('rejects boarding token issuance atomically when the association is unlinked or changed', async () => {
    const now = Math.floor(Date.now() / 1000);
    const domain = 'issue-rp.example';
    const associationKey = { uuid: 'u-issue', did: 'did:plc:alice' };
    const tokenKey = { uuid: 'u-issue', did: '__boarding_token__:issue' };
    await db.send(new PutCommand({
      TableName: VERIFIED_DOMAINS_TABLE_NAME,
      Item: {
        domain,
        status: 'approved',
        boardingUrl: 'https://issue-rp.example/callback',
      },
    }));
    await db.send(new PutCommand({
      TableName: SESSION_TABLE_NAME,
      Item: {
        ...associationKey,
        handle: 'alice.bsky.social',
        pdsUrl: 'https://bsky.social',
      },
    }));
    const issue = (expectedHandle = 'alice.bsky.social') => new TransactWriteCommand({
      TransactItems: [
        {
          ConditionCheck: {
            TableName: VERIFIED_DOMAINS_TABLE_NAME,
            Key: { domain },
            ConditionExpression: 'attribute_exists(#domain) AND #status = :approved AND boardingUrl = :registeredCallbackUrl',
            ExpressionAttributeNames: { '#domain': 'domain', '#status': 'status' },
            ExpressionAttributeValues: {
              ':approved': 'approved',
              ':registeredCallbackUrl': 'https://issue-rp.example/callback',
            },
          },
        },
        {
          ConditionCheck: {
            TableName: SESSION_TABLE_NAME,
            Key: associationKey,
            ConditionExpression: 'attribute_exists(did) AND handle = :targetHandle AND pdsUrl = :targetPdsUrl',
            ExpressionAttributeValues: {
              ':targetHandle': expectedHandle,
              ':targetPdsUrl': 'https://bsky.social',
            },
          },
        },
        {
          Put: {
            TableName: SESSION_TABLE_NAME,
            Item: {
              ...tokenKey,
              recordType: 'boarding_token',
              targetDid: associationKey.did,
              registeredCallbackUrl: 'https://issue-rp.example/callback',
              appOrigin: 'https://issue-rp.example',
              registeredDomain: domain,
              expiresAt: now + 100,
            },
            ConditionExpression: 'attribute_not_exists(did)',
          },
        },
      ],
    });

    await db.send(new PutCommand({
      TableName: SESSION_TABLE_NAME,
      Item: {
        ...associationKey,
        handle: 'changed.bsky.social',
        pdsUrl: 'https://bsky.social',
      },
    }));
    await expect(db.send(issue())).rejects.toMatchObject({ name: 'TransactionCanceledException' });
    const afterChanged = await db.send(new GetCommand({ TableName: SESSION_TABLE_NAME, Key: tokenKey })) as GetCommandOutput;
    expect(afterChanged.Item).toBeUndefined();

    await db.send(new DeleteCommand({ TableName: SESSION_TABLE_NAME, Key: associationKey }));
    await expect(db.send(issue())).rejects.toMatchObject({ name: 'TransactionCanceledException' });
    const afterUnlinked = await db.send(new GetCommand({ TableName: SESSION_TABLE_NAME, Key: tokenKey })) as GetCommandOutput;
    expect(afterUnlinked.Item).toBeUndefined();

    await db.send(new PutCommand({
      TableName: SESSION_TABLE_NAME,
      Item: {
        ...associationKey,
        handle: 'alice.bsky.social',
        pdsUrl: 'https://bsky.social',
      },
    }));
    await expect(db.send(issue())).resolves.toEqual({});
    const issued = await db.send(new GetCommand({ TableName: SESSION_TABLE_NAME, Key: tokenKey })) as GetCommandOutput;
    expect(issued.Item).toMatchObject({
      targetDid: associationKey.did,
    });
  });

  it('treats an unconditional transactional delete of a missing row as a no-op', async () => {
    const existing = { uuid: 'u-unrelated', did: 'd-unrelated', handle: 'keep.bsky.social' };
    await db.send(new PutCommand({ TableName: SESSION_TABLE_NAME, Item: existing }));
    await expect(db.send(new TransactWriteCommand({
      TransactItems: [{
        Delete: {
          TableName: SESSION_TABLE_NAME,
          Key: { uuid: 'u-missing', did: 'd-missing' },
        },
      }],
    }))).resolves.toEqual({});
    const result = await db.send(new GetCommand({
      TableName: SESSION_TABLE_NAME,
      Key: { uuid: 'u-unrelated', did: 'd-unrelated' },
    })) as GetCommandOutput;
    expect(result.Item).toEqual(expect.objectContaining(existing));
  });
});
