import { defineConfig } from "vitest/config";
import { resolve } from "node:path";
export default defineConfig({
  resolve: { alias: { "@": resolve("src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    coverage: {
      include: ["src/server/domain/*.ts"],
      thresholds: { lines: 90 },
    },
    testTimeout: 20000,
  },
});
