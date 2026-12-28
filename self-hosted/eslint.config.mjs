import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Scoped to the active self-hosted frontend graph only. Archived/baseline
// trees (archive/, build/, worker/, db/, examples/, scripts/, tools/, original
// copies) are intentionally outside this config and never linted.
const ACTIVE = [
  "app/**/*.{ts,tsx}",
  "components/self-hosted/**/*.{ts,tsx}",
  "lib/**/*.ts",
  "tests/self-hosted/**/*.ts",
  "proxy.ts",
];

const eslintConfig = defineConfig([
  { files: ACTIVE, extends: [nextVitals, nextTs] },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "archive/**",
    "worker/**",
    "db/**",
    "examples/**",
    "original-copies/**",
    "scripts/**",
    "tools/**",
    "coming-soon/**",
    "designs/**",
    "tests/rendered-html.test.mjs",
    "vite.config.ts",
    "drizzle.config.ts",
    "drizzle/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
