import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    // Tests that start servers must not keep the run alive if one is left open.
    teardownTimeout: 2000,
  },
});
