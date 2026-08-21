import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Reference/design and legacy VPS artifacts are not part of the Next runtime.
    "designs/**",
    "original-copies/**",
    "coming-soon/**",
    "scripts/chatgpt-export/**",
    // Local design/agent/reference workspaces are not application source.
    "hallmark/**",
    "design-lab/**",
    ".agents/**",
    ".sites-runtime/**",
    ".openai/**",
    ".hallmark/**",
    "output/**",
    "screenshots/**",
    "dist/**",
    ".wrangler/**",
    "outputs/**",
    "work/**",
    // Pinned upstream source donors (UP0) are study trees, never linted or built.
    ".upstream/**",
  ]),
]);

export default eslintConfig;
