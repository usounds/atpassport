import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Ignore build artifacts and internal directories.
  globalIgnores([
    ".next/**",
    ".next-e2e/**",
    ".sst/**",
    ".open-next/**",
    "node_modules/**",
    "out/**",
    "build/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
    "sst-env.d.ts",
    "src/lexicons/**",
    "coverage/**",
    "**/__tests__/**",
    "**/*.test.ts",
    "**/*.test.tsx",
  ]),
]);

export default eslintConfig;
