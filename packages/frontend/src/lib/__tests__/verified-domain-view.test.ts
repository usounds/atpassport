import { describe, expect, it } from "vitest";
import * as v from "@atcute/lexicons/validations";
import { toVerifiedDomainView } from "../verified-domain-view";
import type { VerifiedDomain } from "../security";
import { domainSchema } from "@/lexicons/types/net/atpassport/verify/list";

const base: VerifiedDomain = {
  domain: "example.com",
  verifiedByDid: "did:plc:dev",
  status: "approved",
  verifiedAt: "2026-01-01T00:00:00.000Z",
  isPublic: "true",
  method: "oauth",
};

describe("toVerifiedDomainView", () => {
  it("exposes AT Store-managed OAuth sync fields in the list view", () => {
    const view = toVerifiedDomainView({
      ...base,
      appInfoSources: ["atstore"],
      atstoreOAuthClientId: "https://example.com/oauth.json",
      atstoreOAuthSyncedAt: "2026-12-29T00:00:00.000Z",
      atstorePrivacyPolicyUrl: "https://example.com/privacy",
      atstoreTermsOfServiceUrl: "https://example.com/terms",
    });

    expect(view).toMatchObject({
      atstoreOAuthManaged: true,
      atstoreOAuthClientId: "https://example.com/oauth.json",
      atstoreOAuthSyncedAt: "2026-12-29T00:00:00.000Z",
      atstorePrivacyPolicyUrl: "https://example.com/privacy",
      atstoreTermsOfServiceUrl: "https://example.com/terms",
    });
    expect(v.safeParse(domainSchema, view).ok).toBe(true);
  });

  it("exposes normalized categorySlugs without the removed manual category", () => {
    const view = toVerifiedDomainView({
      ...base,
      categorySlugs: ["apps/bluesky", "Invalid", "apps/bluesky"],
      externalAppInfoCategorySlugs: ["apps/bluesky/moderation"],
    });

    expect(view).toMatchObject({
      categorySlugs: ["apps/bluesky"],
      externalAppInfoCategorySlugs: ["apps/bluesky/moderation"],
    });
    expect(view).not.toHaveProperty("category");
    expect(v.safeParse(domainSchema, view).ok).toBe(true);
  });

  it("omits AT Store OAuth fields when no AT Store values exist", () => {
    const view = toVerifiedDomainView({ ...base, appInfoSources: ["manual"] });

    expect(view).not.toHaveProperty("atstoreOAuthManaged");
    expect(view).not.toHaveProperty("atstoreOAuthClientId");
    expect(view).not.toHaveProperty("atstoreOAuthSyncedAt");
    expect(view).not.toHaveProperty("atstorePrivacyPolicyUrl");
    expect(view).not.toHaveProperty("atstoreTermsOfServiceUrl");
    expect(v.safeParse(domainSchema, view).ok).toBe(true);
  });
});
