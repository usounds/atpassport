import fs from "node:fs";
import path from "node:path";
import * as v from "@atcute/lexicons/validations";
import { describe, expect, it } from "vitest";
import { domainSchema } from "../list";
import { inputSchema, oauthMetadataSchema, outputSchema } from "../update";

const repoRoot = path.resolve(__dirname, "../../../../../../../../..");

function readLexiconJson(relativePath: string) {
  const fullPath = path.join(repoRoot, relativePath);
  return JSON.parse(fs.readFileSync(fullPath, "utf8")) as {
    defs: {
      domain?: { properties: Record<string, unknown> };
      input?: { properties: Record<string, unknown>; nullable?: string[] };
      output?: { properties: Record<string, unknown> };
      oauthMetadata?: { required?: string[]; properties: Record<string, unknown> };
    };
  };
}

describe("verify lexicon schema sync", () => {
  it("keeps list.json #domain properties in sync with generated domainSchema", () => {
    const listJson = readLexiconJson("lexicons/net/atpassport/verify/list.json");
    const jsonKeys = Object.keys(listJson.defs.domain!.properties).sort();
    const tsKeys = Object.keys(domainSchema.shape)
      .filter((k) => k !== "$type")
      .sort();
    expect(tsKeys).toEqual(jsonKeys);
  });

  it("keeps update.json #input properties, syncMetadata, and nullable flags in sync with inputSchema", () => {
    const updateJson = readLexiconJson("lexicons/net/atpassport/verify/update.json");
    const inputDef = updateJson.defs.input!;
    const jsonKeys = Object.keys(inputDef.properties).sort();
    const tsKeys = Object.keys(inputSchema.shape)
      .filter((k) => k !== "$type")
      .sort();
    expect(tsKeys).toEqual(jsonKeys);
    expect(inputDef.properties.syncMetadata).toEqual({ type: "boolean" });
    expect(inputDef.properties.dryRun).toEqual({ type: "boolean" });
    expect(inputDef.properties.expectedOAuthClientId).toEqual({ type: "string" });

    const nullableFields = inputDef.nullable ?? [];
    expect(nullableFields.length).toBeGreaterThan(0);

    for (const field of nullableFields) {
      const result = v.safeParse(inputSchema, {
        domain: "example.com",
        isPublic: true,
        [field]: null,
      });
      expect(result.ok, `Expected ${field} to accept null`).toBe(true);
    }

    const syncResult = v.safeParse(inputSchema, {
      domain: "example.com",
      isPublic: true,
      syncMetadata: true,
    });
    expect(syncResult.ok).toBe(true);

    const dryRunResult = v.safeParse(inputSchema, {
      domain: "example.com",
      oauthClientId: "https://example.com/client.json",
      dryRun: true,
    });
    expect(dryRunResult.ok).toBe(true);

    const expectedClientResult = v.safeParse(inputSchema, {
      domain: "example.com",
      syncMetadata: true,
      expectedOAuthClientId: "https://example.com/client.json",
    });
    expect(expectedClientResult.ok).toBe(true);

    const outputKeys = Object.keys(updateJson.defs.output!.properties).sort();
    const tsOutputKeys = Object.keys(outputSchema.shape)
      .filter((k) => k !== "$type")
      .sort();
    expect(tsOutputKeys).toEqual(outputKeys);

    const metadataDef = updateJson.defs.oauthMetadata!;
    const metadataKeys = Object.keys(metadataDef.properties).sort();
    const tsMetadataKeys = Object.keys(oauthMetadataSchema.shape)
      .filter((k) => k !== "$type")
      .sort();
    expect(tsMetadataKeys).toEqual(metadataKeys);
    expect([...(metadataDef.required ?? [])]).toEqual(["oauthClientId"]);
  });
});
