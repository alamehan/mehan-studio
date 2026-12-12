import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "tests/**/*.test.ts",
      "packages/*/tests/**/*.test.ts",
      "apps/*/tests/**/*.test.ts",
    ],
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.cache/**",
      "**/session-logs/**",
      "tests/e2e/**",
    ],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    environment: "node",
    reporters: ["default"],
  },
});
