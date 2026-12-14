import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["apps/**/src/**/*.{ts,tsx}", "packages/**/*.ts"],
      exclude: ["**/*.d.ts", "**/main.tsx"],
      reporter: ["text", "json-summary", "json"],
      thresholds: {
        lines: 85,
        "packages/kinship/**/*.ts": { lines: 95, branches: 95 },
      },
    },
  },
});
