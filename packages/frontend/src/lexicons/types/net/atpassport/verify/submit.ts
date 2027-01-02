import type {} from "@atcute/lexicons";
import * as v from "@atcute/lexicons/validations";
import type {} from "@atcute/lexicons/ambient";

const _inputSchema = /*#__PURE__*/ v.object({
  $type: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.literal("net.atpassport.verify.submit#input"),
  ),
  appInfoSources: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.array(
      /*#__PURE__*/ v.string<
        "atstore" | "manual" | "tokimeki" | (string & {})
      >(),
    ),
  ),
  /**
   * @maxLength 60
   */
  appName: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.constrain(/*#__PURE__*/ v.string(), [
      /*#__PURE__*/ v.stringLength(0, 60),
    ]),
  ),
  /**
   * @maxLength 2048
   */
  boardingUrl: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.constrain(/*#__PURE__*/ v.genericUriString(), [
      /*#__PURE__*/ v.stringLength(0, 2048),
    ]),
  ),
  /**
   * @maxLength 600
   */
  description: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.constrain(/*#__PURE__*/ v.string(), [
      /*#__PURE__*/ v.stringLength(0, 600),
    ]),
  ),
  domain: /*#__PURE__*/ v.string(),
  isPublic: /*#__PURE__*/ v.boolean(),
  method: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.string<"dns" | "file" | "oauth" | (string & {})>(),
  ),
});
const _mainSchema = /*#__PURE__*/ v.procedure("net.atpassport.verify.submit", {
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
const _outputSchema = /*#__PURE__*/ v.object({
  $type: /*#__PURE__*/ v.optional(
    /*#__PURE__*/ v.literal("net.atpassport.verify.submit#output"),
  ),
  error: /*#__PURE__*/ v.optional(/*#__PURE__*/ v.string()),
  success: /*#__PURE__*/ v.boolean(),
});

type input$schematype = typeof _inputSchema;
type main$schematype = typeof _mainSchema;
type output$schematype = typeof _outputSchema;

export interface inputSchema extends input$schematype {}
export interface mainSchema extends main$schematype {}
export interface outputSchema extends output$schematype {}

export const inputSchema = _inputSchema as inputSchema;
export const mainSchema = _mainSchema as mainSchema;
export const outputSchema = _outputSchema as outputSchema;

export interface Input extends v.InferInput<typeof inputSchema> {}
export interface Output extends v.InferInput<typeof outputSchema> {}

export interface $params {}
export type $input = v.InferXRPCBodyInput<mainSchema["input"]>;
export type $output = v.InferXRPCBodyInput<mainSchema["output"]>;

declare module "@atcute/lexicons/ambient" {
  interface XRPCProcedures {
    "net.atpassport.verify.submit": mainSchema;
  }
}
