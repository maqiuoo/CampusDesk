import { defineConfig } from "vitest/config";
import { resolve } from "node:path";
export default defineConfig({
  resolve: { alias: { "@": resolve("src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    coverage: {
      include: ["src/server/**/*.ts"],
      thresholds: { lines: 70, "src/server/domain/*.ts": { lines: 90 } },
    },
    testTimeout: 20000,
  },
});
