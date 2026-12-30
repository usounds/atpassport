import type {} from "@atcute/lexicons";
import * as v from "@atcute/lexicons/validations";
import type {} from "@atcute/lexicons/ambient";

const _domainSchema = /*#__PURE__*/ v.object({
  $type: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.literal("net.atpassport.verify.list#domain"),
  ),
  appInfoSources: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.array(
      /*#__PURE__*/ v.string<
        "atstore" | "manual" | "tokimeki" | (string & {})
      >(),
    ),
  ),
  appName: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string()),
  appUrl: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.genericUriString()),
  atstoreOAuthClientId: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.genericUriString(),
  ),
  atstoreOAuthManaged: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.boolean()),
  atstoreOAuthSyncedAt: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.datetimeString(),
  ),
  atstorePrivacyPolicyUrl: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.genericUriString(),
  ),
  atstoreTermsOfServiceUrl: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.genericUriString(),
  ),
  boardingUrl: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.genericUriString()),
  category: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.string<
      "blog" | "media" | "other" | "social" | "tools" | (string & {})
    >(),
  ),
  categorySlugs: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.array(/*#__PURE__*/ v.string()),
  ),
  /**
   * @maxLength 2400
   * @maxGraphemes 600
   */
  description: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.constrain(/*#__PURE__*/ v.string(), [
      /*#__PURE__*/ v.stringLength(0, 2400),
      /*#__PURE__*/ v.stringGraphemes(0, 600),
    ]),
  ),
  domain: /*#__PURE__*/ v.actorIdentifierString(),
  externalAppInfoCategorySlugs: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.array(/*#__PURE__*/ v.string()),
  ),
  externalAppInfoStale: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.boolean()),
  isPublic: /*#__PURE__*/ v.boolean(),
  manualAppName: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string()),
  metadataSyncedAt: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.datetimeString()),
  method: /*#__PURE__*/ v.string<"dns" | "file" | "oauth" | (string & {})>(),
  oauthClientId: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.genericUriString()),
  privacyPolicyUrl: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.genericUriString(),
  ),
  status: /*#__PURE__*/ v.string<
    "approved" | "pending" | "rejected" | (string & {})
  >(),
  termsOfServiceUrl: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.genericUriString(),
  ),
  verifiedAt: /*#__PURE__*/ v.datetimeString(),
});
const _mainSchema = /*#__PURE__*/ v.query("net.atpassport.verify.list", {
  params: /*#__PURE__*/ v.object({
    refreshDomain: /*#__PURE__*/ v.optional(
      /*#__PURE__*/ v.actorIdentifierString(),
    ),
  }),
  output: {
    type: "lex",
    get schema() {
      return outputSchema;
    },
  },
});
const _outputSchema = /*#__PURE__*/ v.object({
  $type: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.literal("net.atpassport.verify.list#output"),
  ),
  get domains() {
    return /*#__PURE__*/ v.array(domainSchema);
  },
  error: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string()),
  success: /*#__PURE__*/ v.boolean(),
});

type domain$schematype = typeof _domainSchema;
type main$schematype = typeof _mainSchema;
type output$schematype = typeof _outputSchema;

export interface domainSchema extends domain$schematype {}
export interface mainSchema extends main$schematype {}
export interface outputSchema extends output$schematype {}

export const domainSchema = _domainSchema as domainSchema;
export const mainSchema = _mainSchema as mainSchema;
export const outputSchema = _outputSchema as outputSchema;

export interface Domain extends v.InferInput<typeof domainSchema> {}
export interface Output extends v.InferInput<typeof outputSchema> {}

export interface $params extends v.InferInput<mainSchema["params"]> {}
export type $output = v.InferXRPCBodyInput<mainSchema["output"]>;

declare module "@atcute/lexicons/ambient" {
  interface XRPCQueries {
    "net.atpassport.verify.list": mainSchema;
  }
}
