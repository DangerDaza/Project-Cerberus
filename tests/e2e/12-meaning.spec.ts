import { expect, test, type Page } from "@playwright/test";
import type { MeaningStatus } from "../../src/shared/types.ts";
import { ensureConnected, json, openStory, say } from "./helpers.ts";

// Search by meaning, as Settings shows it. No model is ever fetched in a test:
// the stand-in connection hands out fingerprints of its own, which is enough
// to see the switch, the choice of what does the reading, and what it says
// about itself after a reply.

const section = (page: Page) => page.locator("section", { has: page.getByRole("heading", { name: "Search by meaning" }) });
const state = (page: Page) => section(page).locator("[data-meaning-state]");

test.afterEach(async ({ request }) => {
  // Back to how a new install has it, so no other test plays with it on.
  await json(await request.put("/api/meaning", { data: { enabled: false, engine: "builtin", builtinModel: "", connectionId: null, connectionModel: "" } }));
});

test("search by meaning is off until switched on, and says what a download would be before anything is fetched", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");
  await expect(section(page).getByRole("checkbox", { name: /Search memory by meaning as well/ })).not.toBeChecked();
  await expect(state(page)).toHaveAttribute("data-meaning-state", "off");
  await expect(state(page)).toContainText("Off.");
  // The built-in model is named with its size, and nothing has been downloaded.
  await expect(section(page).getByLabel(/^Which model/)).toContainText(/\d+ MB \(not downloaded\)/);
  const status = await json<MeaningStatus>(await request.get("/api/meaning"));
  expect(status.download).toBeNull();
  expect(status.models.every((m) => !m.downloaded)).toBe(true);
});

test("switched on with nothing downloaded, it says so plainly and the story plays on by words", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");
  await section(page).getByRole("checkbox", { name: /Search memory by meaning as well/ }).check();
  await expect(state(page)).toHaveAttribute("data-meaning-state", "failed");
  await expect(state(page)).toContainText(/has not been downloaded yet|without the part that runs a built-in model/);

  await openStory(page, request);
  await say(page, "I hang my coat on the hook by the door.");
});

test("a connection can do the reading, and Settings says what it did before the last reply", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings");
  await section(page).getByLabel("What does the reading").selectOption("connection");
  await section(page).getByLabel("Which connection").selectOption({ label: "Stand-in" });
  await section(page).getByRole("checkbox", { name: /Search memory by meaning as well/ }).check();
  await expect(state(page)).toHaveAttribute("data-meaning-state", /starting|on/);

  await openStory(page, request);
  await say(page, "The spare key is under the blue flowerpot.");
  await say(page, "I look for the key.");

  await page.goto("/#/settings");
  await expect(state(page)).toHaveAttribute("data-meaning-state", "on");
  await expect(section(page).getByText(/Before the last reply it took \d+ thousandths of a second/)).toBeVisible();
  // It survives a reload: the choice is saved, not only shown.
  await page.reload();
  await expect(section(page).getByRole("checkbox", { name: /Search memory by meaning as well/ })).toBeChecked();
  await expect(section(page).getByLabel("What does the reading")).toHaveValue("connection");
});
