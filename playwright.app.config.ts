import { defineConfig } from "@playwright/test";

// Tests of Cerberus as an app: its one window and the hidden story server
// behind it. They open the real app window, built, exactly as a player would
// get it. Run `npm run build` first.
//
// On a machine with no screen (Linux), run them under a pretend one:
//   xvfb-run -a npm run test:app
export default defineConfig({
  testDir: "tests/app",
  // Each test opens its own window on its own ports and its own empty data folder.
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
});
