import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    // Some tests play thirty or more replies in one go, and other files run at the same time.
    testTimeout: 15_000,
    // Tests that start servers must not keep the run alive if one is left open.
    teardownTimeout: 2000,
  },
});
