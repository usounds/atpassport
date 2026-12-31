import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { 
  DynamoDBDocumentClient, 
  PutCommand, 
  GetCommand, 
  DeleteCommand, 
  QueryCommand, 
  UpdateCommand,
  TransactWriteCommand,
  PutCommandInput,
  GetCommandInput,
  DeleteCommandInput,
  QueryCommandInput,
  UpdateCommandInput
} from "@aws-sdk/lib-dynamodb";

import { Resource } from "sst";

export const SESSION_TABLE_NAME =
  process.env.DYNAMODB_TABLE_NAME ||
  (typeof Resource !== "undefined" && "AtPassportSessions" in Resource
    ? Resource.AtPassportSessions.name
    : "AtPassportSessions");

export const SHARE_TOKENS_TABLE_NAME =
  process.env.SHARE_TOKENS_TABLE_NAME ||
  (typeof Resource !== "undefined" && "AtPassportShareTokens" in Resource
    ? Resource.AtPassportShareTokens.name
    : "AtPassportShareTokens");

export const VERIFIED_DOMAINS_TABLE_NAME =
  process.env.VERIFIED_DOMAINS_TABLE_NAME ||
  (typeof Resource !== "undefined" && "AtPassportVerifiedDomains" in Resource
    ? Resource.AtPassportVerifiedDomains.name
    : "AtPassportVerifiedDomains");

// --- Database Stub Implementation ---
// Next.js のホットリロード間でデータを保持するために global を使用
const globalForDb = globalThis as unknown as {
  memoryTables: Record<string, Record<string, unknown>[]>;
};

if (!globalForDb.memoryTables) {
  globalForDb.memoryTables = {
    [SESSION_TABLE_NAME]: [],
    [SHARE_TOKENS_TABLE_NAME]: [],
    [VERIFIED_DOMAINS_TABLE_NAME]: [],
  };
}

const memoryTables = globalForDb.memoryTables;

// Seed deterministic verified domains strictly for local Playwright E2E runs.
if (
  process.env.E2E_TEST === "true" &&
  process.env.NODE_ENV !== "production" &&
  memoryTables[VERIFIED_DOMAINS_TABLE_NAME].length === 0
) {
  memoryTables[VERIFIED_DOMAINS_TABLE_NAME].push(
    {
      domain: "ssr-rp.example",
      verifiedByDid: "did:plc:e2eowner",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      method: "oauth",
      status: "approved",
      isPublic: "true",
      appName: "SSR Boarding App",
      appUrl: "http://127.0.0.1:4199",
      description: "Server-side callback RP using createStartRedirectIfRequested() + handleCallbackRequest(). This example validates the returned state and preserves the required custom parameters.",
      boardingUrl: "http://127.0.0.1:4199/callback",
    },
    {
      domain: "spa-rp.example",
      verifiedByDid: "did:plc:e2eowner",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      method: "oauth",
      status: "approved",
      isPublic: "true",
      appName: "SPA Boarding App",
      appUrl: "http://127.0.0.1:4199",
      description: "SPA RP using passport.startIfRequested() on /spa-callback",
      boardingUrl: "http://127.0.0.1:4199/spa-callback",
    },
    {
      domain: "express-rp.example",
      verifiedByDid: "did:plc:e2eowner",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      method: "oauth",
      status: "approved",
      isPublic: "true",
      appName: "Express Boarding App",
      description: "Direct login example.",
      boardingUrl: "https://express-rp.example/callback",
    },
    {
      domain: "rich-catalog.example",
      verifiedByDid: "did:plc:e2eowner",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      method: "oauth",
      status: "approved",
      isPublic: "true",
      appInfoSources: ["atstore"],
      externalAppInfoSourcesKey: "atstore",
      externalAppInfoCategoriesCheckedAt: Date.now(),
      externalVerificationsCheckedAt: Date.now(),
      atstorePublishedByDeveloper: true,
      tokimekiVerifiedByDeveloper: false,
      externalAppInfoName: "Rich Catalog App",
      externalAppInfoCategorySlugs: ["tools/scheduling"],
      externalAppInfoAppTags: ["productivity"],
      externalAppInfoDescription: "A short introduction.",
      externalAppInfoFullDescription: "The detailed description of the catalog app, including its features and how to use them.",
      externalAppInfoHeroImageUrl: "https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:e2eowner/cover@jpeg",
      externalAppInfoScreenshotUrls: [1, 2, 3, 4].map(i => `https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:e2eowner/screenshot${i}@jpeg`),
      externalAppInfoIconUrl: null,
      externalAppInfoLocalized: null,
    },
    {
      domain: "legacy-rp.example",
      verifiedByDid: "did:plc:e2eowner",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      method: "oauth",
      status: "approved",
      isPublic: "true",
    },
    {
      domain: "bluesky-client.example",
      verifiedByDid: "did:plc:e2eowner",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      method: "oauth",
      status: "approved",
      isPublic: "true",
      appInfoSources: ["atstore"],
      externalAppInfoSourcesKey: "atstore",
      externalAppInfoCategoriesCheckedAt: Date.now(),
      externalVerificationsCheckedAt: Date.now(),
      atstorePublishedByDeveloper: true,
      tokimekiVerifiedByDeveloper: false,
      externalAppInfoName: "Bluesky Client App",
      externalAppInfoCategorySlugs: ["apps/bluesky/client"],
      externalAppInfoAppTags: ["social"],
      externalAppInfoDescription: "A social client for Bluesky.",
      externalAppInfoFullDescription: "Detailed description of the Bluesky client sample app.",
      externalAppInfoHeroImageUrl: null,
      externalAppInfoScreenshotUrls: null,
      externalAppInfoIconUrl: null,
      externalAppInfoLocalized: null,
    },
    {
      domain: "bluesky-moderation.example",
      verifiedByDid: "did:plc:e2eowner",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      method: "oauth",
      status: "approved",
      isPublic: "true",
      appInfoSources: ["atstore"],
      externalAppInfoSourcesKey: "atstore",
      externalAppInfoCategoriesCheckedAt: Date.now(),
      externalVerificationsCheckedAt: Date.now(),
      atstorePublishedByDeveloper: true,
      tokimekiVerifiedByDeveloper: false,
      externalAppInfoName: "Bluesky Moderation App",
      externalAppInfoCategorySlugs: ["apps/bluesky/moderation"],
      externalAppInfoAppTags: ["social", "developer"],
      externalAppInfoDescription: "Moderation tools for Bluesky.",
      externalAppInfoFullDescription: "Detailed description of the Bluesky moderation sample app.",
      externalAppInfoHeroImageUrl: null,
      externalAppInfoScreenshotUrls: null,
      externalAppInfoIconUrl: null,
      externalAppInfoLocalized: null,
    },
    {
      domain: "pds-tool.example",
      verifiedByDid: "did:plc:e2eowner",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      method: "oauth",
      status: "approved",
      isPublic: "true",
      appInfoSources: ["atstore"],
      externalAppInfoSourcesKey: "atstore",
      externalAppInfoCategoriesCheckedAt: Date.now(),
      externalVerificationsCheckedAt: Date.now(),
      atstorePublishedByDeveloper: true,
      tokimekiVerifiedByDeveloper: false,
      externalAppInfoName: "PDS Developer Tool",
      externalAppInfoCategorySlugs: ["protocol/pds"],
      externalAppInfoAppTags: ["developer"],
      externalAppInfoDescription: "Run and inspect a PDS.",
      externalAppInfoFullDescription: "Detailed description of the PDS developer tool sample app.",
      externalAppInfoHeroImageUrl: null,
      externalAppInfoScreenshotUrls: null,
      externalAppInfoIconUrl: null,
      externalAppInfoLocalized: null,
    },
  );
}

/**
 * DynamoDB Client Stub
 * AWS に接続できない場合にインメモリで動作をシミュレートします
 */
type StubCommand = PutCommand | GetCommand | DeleteCommand | QueryCommand | UpdateCommand | TransactWriteCommand;

function stubConditionSatisfied(
  existing: Record<string, unknown> | undefined,
  condition: string,
  values: Record<string, unknown>,
): boolean {
  if (condition.includes("attribute_exists") && !existing) return false;
  if (condition.includes("attribute_not_exists") && existing) return false;
  if (condition.includes("recordType = :recordType") && existing?.recordType !== values[":recordType"]) {
    return false;
  }
  if (condition.includes("targetDid = :targetDid") && existing?.targetDid !== values[":targetDid"]) {
    return false;
  }
  if (condition.includes("handle = :targetHandle") && existing?.handle !== values[":targetHandle"]) {
    return false;
  }
  if (condition.includes("pdsUrl = :targetPdsUrl") && existing?.pdsUrl !== values[":targetPdsUrl"]) {
    return false;
  }
  if (condition.includes("registeredCallbackUrl = :registeredCallbackUrl")
    && existing?.registeredCallbackUrl !== values[":registeredCallbackUrl"]) {
    return false;
  }
  if (condition.includes("boardingUrl = :registeredCallbackUrl")
    && existing?.boardingUrl !== values[":registeredCallbackUrl"]) {
    return false;
  }
  if (condition.includes("appOrigin = :appOrigin") && existing?.appOrigin !== values[":appOrigin"]) {
    return false;
  }
  if (condition.includes("registeredDomain = :registeredDomain")
    && existing?.registeredDomain !== values[":registeredDomain"]) {
    return false;
  }
  if (values[":approved"] !== undefined && existing?.status !== values[":approved"]) {
    return false;
  }
  if (condition.includes("expiresAt > :now")
    && (typeof existing?.expiresAt !== "number" || existing.expiresAt <= (values[":now"] as number))) {
    return false;
  }
  return true;
}

async function handleStubCommand(command: StubCommand) {
  if (command instanceof TransactWriteCommand) {
    const transactItems = command.input.TransactItems || [];
    if (transactItems.length > 0 && transactItems.every(({ Update }) => Boolean(Update))) {
      // Mirror the position swap: validate every row before changing any of them.
      const changes = transactItems.map(({ Update }) => {
        const values = Update?.ExpressionAttributeValues;
        if (!Update || Update.TableName !== SESSION_TABLE_NAME || !Update.Key || !values || !(':next' in values)) {
          throw new Error('Unsupported transaction');
        }
        const key = Update.Key;
        const row = memoryTables[SESSION_TABLE_NAME].find(item => item.uuid === key.uuid && item.did === key.did);
        if (!row || row.sortOrder !== values[':current']) throw new Error('Handle order changed');
        return { row, position: values[':next'] };
      });
      changes.forEach(({ row, position }) => { row.sortOrder = position; });
      return {};
    }

    if (
      transactItems.length > 0
      && transactItems.every(({ Update, ConditionCheck, Delete, Put }) => (
        !Update && Boolean(ConditionCheck || Delete || Put)
      ))
    ) {
      const cancelled = () => Object.assign(new Error("Transaction cancelled"), {
        name: "TransactionCanceledException",
      });
      const deletions = new Map<Record<string, unknown>[], number[]>();
      const puts: Array<{ table: Record<string, unknown>[]; item: Record<string, unknown> }> = [];
      for (const { ConditionCheck, Delete, Put } of transactItems) {
        if (ConditionCheck) {
          if (!ConditionCheck.TableName) throw cancelled();
          const table = memoryTables[ConditionCheck.TableName] || (memoryTables[ConditionCheck.TableName] = []);
          const key = ConditionCheck.Key || {};
          const existing = table.find(row => Object.keys(key).every(k => row[k] === key[k]));
          if (!stubConditionSatisfied(
            existing,
            ConditionCheck.ConditionExpression || "",
            ConditionCheck.ExpressionAttributeValues || {},
          )) {
            throw cancelled();
          }
        }
        if (Delete) {
          if (!Delete.TableName) throw cancelled();
          const table = memoryTables[Delete.TableName] || (memoryTables[Delete.TableName] = []);
          const key = Delete.Key || {};
          const idx = table.findIndex(row => Object.keys(key).every(k => row[k] === key[k]));
          const existing = idx >= 0 ? table[idx] : undefined;
          if (!stubConditionSatisfied(
            existing,
            Delete.ConditionExpression || "",
            Delete.ExpressionAttributeValues || {},
          )) {
            throw cancelled();
          }
          if (idx >= 0) {
            const indices = deletions.get(table) || [];
            indices.push(idx);
            deletions.set(table, indices);
          }
        }
        if (Put) {
          if (!Put.TableName || !Put.Item) throw cancelled();
          const table = memoryTables[Put.TableName] || (memoryTables[Put.TableName] = []);
          const item = Put.Item as Record<string, unknown>;
          const keyFields = ["uuid", "did", "token", "domain"];
          const existingIdx = table.findIndex(row => (
            keyFields.filter(k => item[k]).every(k => row[k] === item[k])
          ));
          const existing = existingIdx >= 0 ? table[existingIdx] : undefined;
          if (!stubConditionSatisfied(
            existing,
            Put.ConditionExpression || "",
            Put.ExpressionAttributeValues || {},
          )) {
            throw cancelled();
          }
          puts.push({ table, item });
        }
      }
      for (const [table, indices] of deletions) {
        indices.sort((a, b) => b - a).forEach(idx => table.splice(idx, 1));
      }
      for (const { table, item } of puts) {
        const currentIdx = table.findIndex(row => (
          ["uuid", "did", "token", "domain"].filter(k => item[k]).every(k => row[k] === item[k])
        ));
        if (currentIdx >= 0) table[currentIdx] = { ...item };
        else table.push({ ...item });
      }
      return {};
    }
    throw new Error('Unsupported transaction');
  }

  const tableName = (command.input as { TableName?: string }).TableName;
  if (!tableName) return { Items: [], Item: null };

  const table = memoryTables[tableName] || (memoryTables[tableName] = []);

  if (command instanceof PutCommand) {
    const input = command.input as PutCommandInput;
    if (!input.Item) return {};
    const itemToPut = input.Item;
    // 重複チェック用のキーを特定
    const keyFields = ["uuid", "did", "token", "domain"];
    const existingIdx = table.findIndex(item => 
      keyFields.filter(k => itemToPut[k]).every(k => item[k] === itemToPut[k])
    );
    // Mirror DynamoDB PutItem semantics by replacing the full item so omitted attributes are removed.
    if (existingIdx >= 0) table[existingIdx] = { ...itemToPut };
    else table.push({ ...itemToPut });
    return {};
  }

  if (command instanceof GetCommand) {
    const input = command.input as GetCommandInput;
    if (!input.Key) return { Item: null };
    const keyToGet = input.Key;
    const item = table.find(item => 
      Object.keys(keyToGet).every(k => item[k] === keyToGet[k])
    );
    return { Item: item ? { ...item } : undefined };
  }

  if (command instanceof DeleteCommand) {
    const input = command.input as DeleteCommandInput;
    if (!input.Key) return {};
    const keyToDelete = input.Key;
    const idx = table.findIndex(item => 
      Object.keys(keyToDelete).every(k => item[k] === keyToDelete[k])
    );

    const condition = input.ConditionExpression || "";
    const values = input.ExpressionAttributeValues || {};
    const existing = idx >= 0 ? table[idx] : undefined;
    if (!stubConditionSatisfied(existing, condition, values)) {
      throw Object.assign(new Error("The conditional request failed"), {
        name: "ConditionalCheckFailedException",
      });
    }

    if (idx >= 0) {
      const [deleted] = table.splice(idx, 1);
      if (input.ReturnValues === "ALL_OLD") {
        return { Attributes: deleted };
      }
    }
    return {};
  }

  if (command instanceof QueryCommand) {
    const input = command.input as QueryCommandInput;
    const values = input.ExpressionAttributeValues || {};
    let items = [...table];

    // uuid 条件
    if (values[":uuid"]) {
      items = items.filter(item => item.uuid === values[":uuid"]);
    }
    // isPublic 条件 (DirectoryPage 用)
    if (values[":true"]) {
      items = items.filter(item => item.isPublic === values[":true"]);
    }
    // DID 条件 (getVerificationStatus 用の代わりなどの簡易実装)
    if (values[":did"]) {
      items = items.filter(item => item.did === values[":did"] || item.verifiedByDid === values[":did"]);
    }
    if (values[":verifiedByDid"]) {
      items = items.filter(item => item.verifiedByDid === values[":verifiedByDid"]);
    }

    // verifiedAt によるソート (ScanIndexForward: false のシミュレーション)
    if (input.ScanIndexForward === false) {
      items.sort((a, b) => {
        const valA = (a as { verifiedAt?: string }).verifiedAt || '';
        const valB = (b as { verifiedAt?: string }).verifiedAt || '';
        return valB.localeCompare(valA);
      });
    }

    return { Items: items };
  }

  if (command instanceof UpdateCommand) {
    const input = command.input as UpdateCommandInput;
    const { Key, ExpressionAttributeValues, ExpressionAttributeNames } = input;
    if (!Key) return {};
    const item = table.find(item => 
      Object.keys(Key).every(k => item[k] === Key[k])
    );

    const condition = input.ConditionExpression || "";
    const values = ExpressionAttributeValues || {};
    const names = ExpressionAttributeNames || {};
    if (condition.includes("attribute_exists") && !item) {
      throw Object.assign(new Error("The conditional request failed"), {
        name: "ConditionalCheckFailedException",
      });
    }
    const expiryThreshold = condition.includes("expiresAt > :renewAfter")
      ? values[":renewAfter"]
      : condition.includes("expiresAt > :now")
        ? values[":now"]
        : undefined;
    if (expiryThreshold !== undefined
      && (typeof item?.expiresAt !== "number" || item.expiresAt <= (expiryThreshold as number))) {
      throw Object.assign(new Error("The conditional request failed"), {
        name: "ConditionalCheckFailedException",
      });
    }
    if (condition.includes("= :expectedDid")) {
      if (!item || item.verifiedByDid !== values[":expectedDid"]) {
        throw Object.assign(new Error("The conditional request failed"), {
          name: "ConditionalCheckFailedException",
        });
      }
    }
    if (condition.includes("= :expectedVerifiedAt")) {
      if (!item || item.verifiedAt !== values[":expectedVerifiedAt"]) {
        throw Object.assign(new Error("The conditional request failed"), {
          name: "ConditionalCheckFailedException",
        });
      }
    }

    if (item && input.UpdateExpression) {
      const setClause = extractUpdateClause(input.UpdateExpression, 'SET');
      if (setClause && ExpressionAttributeValues) {
        const assignments = setClause.split(",").map((s) => s.trim()).filter(Boolean);
        assignments.forEach((assign: string) => {
          const parts = assign.split(" = ");
          if (parts.length === 2) {
            const actualName = names[parts[0].trim()] || parts[0].trim().replace(/^#/, '');
            const actualVal = ExpressionAttributeValues[parts[1].trim()];
            (item as Record<string, unknown>)[actualName] = actualVal;
          }
        });
      }
      const removeClause = extractUpdateClause(input.UpdateExpression, 'REMOVE');
      if (removeClause) {
        const targets = removeClause.split(",").map((s) => s.trim()).filter(Boolean);
        targets.forEach((target: string) => {
          const actualName = names[target] || target.replace(/^#/, '');
          delete (item as Record<string, unknown>)[actualName];
        });
      }
    }
    if (item && input.ReturnValues === 'ALL_NEW') return { Attributes: { ...item } };
    return {};
  }

  return { Items: [], Item: null };
}

function extractUpdateClause(expr: string, keyword: 'SET' | 'REMOVE'): string | null {
  const parts = expr.split(/\b(SET|REMOVE)\b/);
  for (let i = 1; i < parts.length; i += 2) {
    if (parts[i] === keyword) {
      return (parts[i + 1] ?? '').trim();
    }
  }
  return null;
}

const createStub = (originalClient: DynamoDBDocumentClient) => {
  return {
    send: async <T>(command: StubCommand): Promise<T> => {
      // Keep local Playwright E2E runs strictly isolated from real AWS DynamoDB.
      if (process.env.E2E_TEST === "true" && process.env.NODE_ENV !== "production") {
        return handleStubCommand(command) as unknown as T;
      }

      const isLocalDev = process.env.NODE_ENV === "development" && !process.env.USE_AWS_REAL_DB;

      if (!isLocalDev) {
        // In production, never fall back to stub to prevent data leaking between users
        return await (originalClient as { send: (cmd: unknown) => Promise<T> }).send(command);
      }

      try {
        if (!process.env.AWS_ACCESS_KEY_ID && !process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI) {
           throw { name: "CredentialsError" };
        }
        return await (originalClient as { send: (cmd: unknown) => Promise<T> }).send(command);
      } catch (e: unknown) {
        const error = e as { name?: string; code?: string; __type?: string };
        const errorName = error.name || error.code || error.__type || "";
        const isResourceError = 
          errorName.includes("ResourceNotFound") || 
          errorName.includes("CredentialsError") || 
          errorName.includes("NoCredentials") ||
          errorName.includes("AccessDenied") ||
          errorName.includes("ValidationException") ||
          errorName.includes("UnrecognizedClientException");
        
        if (isLocalDev && isResourceError) {
          console.warn('⚠️ [DynamoDB Stub] Falling back to memory for command: %s', command.constructor.name);
          return handleStubCommand(command) as unknown as T;
        }
        throw e;
      }
    },
  };
};

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || "us-east-1",
  ...(process.env.DYNAMODB_ENDPOINT ? { endpoint: process.env.DYNAMODB_ENDPOINT } : {}),
});

const realDocClient = DynamoDBDocumentClient.from(client);

export const db = createStub(realDocClient);
