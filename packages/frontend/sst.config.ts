export default $config({
  app(input) {
    return {
      name: "atpassport",
      removal: input?.stage === "production" ? "retain" : "remove",
      home: "aws",
      build: {
        nodejs: {
          version: "24.x"
        }
      }
    };
  },
  async run() {
    const sessionSecret = new sst.Secret("SessionSecret");
    const nextServerActionsEncryptionKey = new sst.Secret("NextServerActionsEncryptionKey");
    // production and preview sit behind the Cloudflare proxy, which sends this
    // value in x-atpassport-origin-auth (Transform Rule). Empty = not set yet.
    const cloudflareOriginSecret = new sst.Secret("CloudflareOriginSecret", "");
    const behindCloudflare = $app.stage === "production" || $app.stage === "preview";

    const table = new sst.aws.Dynamo("AtPassportSessions", {
      deletionProtection: $app.stage === "production",
      fields: {
        uuid: "string",
        did: "string",
      },
      primaryIndex: { hashKey: "uuid", rangeKey: "did" },
      ttl: "expiresAt",
    });

    const shareTokensTable = new sst.aws.Dynamo("AtPassportShareTokens", {
      deletionProtection: $app.stage === "production",
      fields: {
        token: "string",
      },
      primaryIndex: { hashKey: "token" },
      ttl: "expiresAt",
    });

    const verifiedDomainsTable = new sst.aws.Dynamo("AtPassportVerifiedDomains", {
      deletionProtection: $app.stage === "production",
      fields: {
        domain: "string",
        isPublic: "string",
        verifiedAt: "string",
        verifiedByDid: "string",
      },
      primaryIndex: { hashKey: "domain" },
      globalIndexes: {
        PublicVerifiedIndex: {
          hashKey: "isPublic",
          rangeKey: "verifiedAt",
          projection: "all",
        },
        VerifiedByDidIndex: {
          hashKey: "verifiedByDid",
          rangeKey: "verifiedAt",
          projection: "all",
        },
      },
    });

    // Fixed-window counters for rate limiting, shared by every server instance
    const rateLimitsTable = new sst.aws.Dynamo("AtPassportRateLimits", {
      fields: {
        key: "string",
      },
      primaryIndex: { hashKey: "key" },
      ttl: "expiresAt",
      transform: {
        // Counters are disposable: no backups needed
        table: (args) => {
          args.pointInTimeRecovery = { enabled: false };
        },
      },
    });

    const app = new sst.aws.Nextjs("AtPassportApp", {
      path: ".",
      openNextVersion: "4.2.2",
      link: [table, shareTokensTable, verifiedDomainsTable, rateLimitsTable, sessionSecret, nextServerActionsEncryptionKey],
      permissions: [
        {
          actions: ["dynamodb:Query", "dynamodb:Scan", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"],
          resources: [
            table.arn,
            $util.interpolate`${table.arn}/index/*`,
            shareTokensTable.arn,
            $util.interpolate`${shareTokensTable.arn}/index/*`,
            verifiedDomainsTable.arn,
            $util.interpolate`${verifiedDomainsTable.arn}/index/*`,
            rateLimitsTable.arn,
          ],
        },
      ],
      environment: {
        SESSION_SECRET: sessionSecret.value,
        NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: nextServerActionsEncryptionKey.value,
        NEXT_PUBLIC_URL: 
          $app.stage === "production" ? "https://atpassport.net" : 
          $app.stage === "preview" ? "https://preview.atpassport.net" : 
          "https://dev.atpassport.net",
      },
      edge: {
        viewerRequest: {
          // Sets x-atpassport-client-ip for rate limiting (CLIENT_IP_HEADER in
          // src/lib/rate-limit.ts), always overwriting any client-supplied value.
          injection: behindCloudflare
            ? cloudflareOriginSecret.value.apply((secret) => clientIpBehindCloudflare(secret))
            : `event.request.headers["x-atpassport-client-ip"] = { value: event.viewer.ip };`,
        },
      },
      transform: {
        server: (args) => {
          args.memory = "1024 MB";
          args.timeout = "30 seconds";
          // Last-resort cap on concurrent instances so a flood that gets past
          // Cloudflare cannot run up the bill. Keep it well above normal
          // load: one page view fires 5-10 requests at once (RSC prefetch),
          // and 5 already throttled a single visitor on preview.
          // Reserved concurrency needs 100 unreserved executions left in the
          // account (quota 400), so keep the total of all reservations <= 300.
          args.concurrency = { reserved: $app.stage === "production" ? 100 : 30 };
          if (args.url && typeof args.url === "object") {
            args.url.cors = false;
          } else {
            args.url = { cors: false };
          }
        },
        imageOptimizer: (args) => {
          // Image resizing is CPU-heavy and easy to abuse
          args.concurrency = { reserved: $app.stage === "production" ? 5 : 2 };
        },
      },
      domain: $app.stage === "production" ? {
        name: "atpassport.net",
        dns: false,
        cert: "arn:aws:acm:us-east-1:036820509199:certificate/8079cb72-a379-4240-b071-8274653e6ace"
      } : $app.stage === "preview" ? {
        name: "preview.atpassport.net",
        dns: false,
        cert: "arn:aws:acm:us-east-1:036820509199:certificate/5fcb00ba-ef88-4d6f-b909-21a1237ac677"
      } : undefined,
    });

    return { url: app.url };
  },
});

/**
 * CloudFront viewer-request code for a site behind the Cloudflare proxy.
 * There, event.viewer.ip is a Cloudflare server shared by many users, and the
 * real client is in cf-connecting-ip. That header is trusted only when the
 * request carries the secret set by Cloudflare, because anyone can reach
 * CloudFront directly and send it. Otherwise the client IP header is removed
 * and the app falls back to x-forwarded-for. Requests are never blocked, so a
 * missing Cloudflare rule cannot take the site down.
 */
function clientIpBehindCloudflare(secret: string): string {
  return `
var h = event.request.headers;
var auth = h["x-atpassport-origin-auth"];
var fromCloudflare = ${JSON.stringify(secret)} !== "" && auth !== undefined && auth.value === ${JSON.stringify(secret)};
delete h["x-atpassport-origin-auth"];
if (fromCloudflare && h["cf-connecting-ip"]) {
  h["x-atpassport-client-ip"] = { value: h["cf-connecting-ip"].value };
} else {
  delete h["x-atpassport-client-ip"];
}
`;
}
