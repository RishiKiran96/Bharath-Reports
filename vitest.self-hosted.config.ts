// Vitest config for the self-hosted slice's React component tests
// (self-hosted/tests/components/). The "@" alias points at ./self-hosted/ so
// those components import their own lib/i18n/catalog modules. Kept separate
// from vitest.config.ts (root app) — run with:
//   npm run test:self-hosted-components
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./self-hosted/", import.meta.url)),
    },
    // self-hosted/ has its own node_modules (incl. react); force the single
    // root copy that @testing-library/react renders with, or hooks break.
    dedupe: ["react", "react-dom"],
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["self-hosted/tests/components/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["**/node_modules/**"],
    css: false,
  },
});
