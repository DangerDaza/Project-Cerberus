import { defineConfig } from "@playwright/test";

// A few copies can run side by side, each on a port of its own. A handful of tests name the usual port, and only run on it.
const PORT = Number(process.env.CERBERUS_E2E_PORT ?? 42171);

// A test's own requests come seconds apart, and one sent in the moment the server closes an idle connection
// (Node does after five seconds) is lost as "read ECONNRESET". Every server the tests start keeps them open for the whole run.
process.env.CERBERUS_KEEP_ALIVE_MS ??= "600000";

// Browser tests run against the built app, exactly as a player would get it.
// Run `npm run build` first.
export default defineConfig({
  testDir: "tests/e2e",
  // One shared server and one narrator setting, so one test at a time.
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: `http://localhost:${PORT}/api/state`,
    env: { CERBERUS_PORT: String(PORT), CERBERUS_OUTSIDE_PORT: String(PORT + 1), CERBERUS_PARTY: "hand" },
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "pipe",
  },
});
