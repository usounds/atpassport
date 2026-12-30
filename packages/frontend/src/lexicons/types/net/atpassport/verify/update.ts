import type {} from "@atcute/lexicons";
import * as v from "@atcute/lexicons/validations";
import type {} from "@atcute/lexicons/ambient";
import * as NetAtpassportVerifyList from "./list.js";

const _inputSchema = /*#__PURE__*/ v.object({
  $type: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.literal("net.atpassport.verify.update#input"),
  ),
  appInfoSources: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.array(
      /*#__PURE__*/ v.string<
        "atstore" | "manual" | "tokimeki" | (string & {})
      >(),
    ),
  ),
  appName: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.nullable(/*#__PURE__*/ v.string()),
  ),
  boardingUrl: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.nullable(/*#__PURE__*/ v.string()),
  ),
  category: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.nullable(/*#__PURE__*/ v.string()),
  ),
  categorySlugs: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.nullable(/*#__PURE__*/ v.array(/*#__PURE__*/ v.string())),
  ),
  description: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.nullable(/*#__PURE__*/ v.string()),
  ),
  domain: /*#__PURE__*/ v.string(),
  dryRun: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.boolean()),
  expectedOAuthClientId: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string()),
  isPublic: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.boolean()),
  oauthClientId: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.nullable(/*#__PURE__*/ v.string()),
  ),
  privacyPolicyUrl: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.nullable(/*#__PURE__*/ v.string()),
  ),
  syncMetadata: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.boolean()),
  termsOfServiceUrl: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.nullable(/*#__PURE__*/ v.string()),
  ),
});
const _mainSchema = /*#__PURE__*/ v.procedure("net.atpassport.verify.update", {
  params: null,
  input: {
    type: "lex",
    get schema() {
      return inputSchema;
    },
  },
  output: {
    type: "lex",
    get schema() {
      return outputSchema;
    },
  },
});
const _oauthMetadataSchema = /*#__PURE__*/ v.object({
  $type: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.literal("net.atpassport.verify.update#oauthMetadata"),
  ),
  appName: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.nullable(/*#__PURE__*/ v.string()),
  ),
  appUrl: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.nullable(/*#__PURE__*/ v.genericUriString()),
  ),
  oauthClientId: /*#__PURE__*/ v.genericUriString(),
  privacyPolicyUrl: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.nullable(/*#__PURE__*/ v.genericUriString()),
  ),
  termsOfServiceUrl: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.nullable(/*#__PURE__*/ v.genericUriString()),
  ),
});
const _outputSchema = /*#__PURE__*/ v.object({
  $type: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.literal("net.atpassport.verify.update#output"),
  ),
  error: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string()),
  get oauthMetadata() {
    return /*#__PURE__*/ v.optional(oauthMetadataSchema);
  },
  success: /*#__PURE__*/ v.boolean(),
  get updatedDomain() {
    return /*#__PURE__*/ v.optional(NetAtpassportVerifyList.domainSchema);
  },
});

type input$schematype = typeof _inputSchema;
type main$schematype = typeof _mainSchema;
type oauthMetadata$schematype = typeof _oauthMetadataSchema;
type output$schematype = typeof _outputSchema;

export interface inputSchema extends input$schematype {}
export interface mainSchema extends main$schematype {}
export interface oauthMetadataSchema extends oauthMetadata$schematype {}
export interface outputSchema extends output$schematype {}

export const inputSchema = _inputSchema as inputSchema;
export const mainSchema = _mainSchema as mainSchema;
export const oauthMetadataSchema = _oauthMetadataSchema as oauthMetadataSchema;
export const outputSchema = _outputSchema as outputSchema;

export interface Input extends v.InferInput<typeof inputSchema> {}
export interface OauthMetadata extends v.InferInput<
  typeof oauthMetadataSchema
> {}
export interface Output extends v.InferInput<typeof outputSchema> {}

export interface $params {}
export type $input = v.InferXRPCBodyInput<mainSchema["input"]>;
export type $output = v.InferXRPCBodyInput<mainSchema["output"]>;

declare module "@atcute/lexicons/ambient" {
  interface XRPCProcedures {
    "net.atpassport.verify.update": mainSchema;
  }
}
