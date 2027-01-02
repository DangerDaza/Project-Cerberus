import { expect, test, type Page } from "@playwright/test";
import type { MeaningStatus } from "../../src/shared/types.ts";
import { ensureConnected, json, openStory, say } from "./helpers.ts";

// Search by meaning, as Settings shows it. No model is ever fetched in a test:
// the stand-in connection hands out fingerprints of its own, which is enough
// to see the switch, the choice of what does the reading, and what it says
// about itself after a reply.

// Its row on Settings' Memory page. What does the reading is chosen under the row's "More".
const section = (page: Page) => page.locator("#settings-meaning");
const onOff = (page: Page) => section(page).getByRole("checkbox", { name: "Search by meaning", exact: true });
const more = (page: Page) => section(page).getByRole("button", { name: "More" }).click();
const state = (page: Page) => section(page).locator("[data-meaning-state]");

test.afterEach(async ({ request }) => {
  // Back to how a new install has it, so no other test plays with it on.
  await json(await request.put("/api/meaning", { data: { enabled: false, engine: "builtin", builtinModel: "", connectionId: null, connectionModel: "" } }));
});

test("search by meaning is off until switched on, and says what a download would be before anything is fetched", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/meaning");
  await expect(onOff(page)).not.toBeChecked();
  await expect(state(page)).toHaveAttribute("data-meaning-state", "off");
  await expect(state(page)).toContainText("Off.");
  await more(page);
  // The built-in model is named with its size, and nothing has been downloaded.
  // Which model it is is not a choice: the row only says so.
  await expect(section(page).getByLabel(/^Which model/)).toHaveCount(0);
  await expect(section(page).locator("[data-meaning-model]")).toContainText(/It reads with .+ \(\d+ MB, not downloaded yet\)/);
  const status = await json<MeaningStatus>(await request.get("/api/meaning"));
  expect(status.download).toBeNull();
  expect(status.models.every((m) => !m.downloaded)).toBe(true);
});

test("switched on with nothing downloaded, it says so plainly and the story plays on by words", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/meaning");
  await onOff(page).check();
  await expect(state(page)).toHaveAttribute("data-meaning-state", "failed");
  await expect(state(page)).toContainText(/has not been downloaded yet|without the part that runs a built-in model/);

  await openStory(page, request);
  await say(page, "I hang my coat on the hook by the door.");
});

test("a connection can do the reading, and Settings says what it did before the last reply", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/meaning");
  await more(page);
  await section(page).getByLabel("What does the reading").selectOption("connection");
  await section(page).getByLabel("Which connection").selectOption({ label: "Stand-in" });
  await onOff(page).check();
  await expect(state(page)).toHaveAttribute("data-meaning-state", /starting|on/);

  await openStory(page, request);
  await say(page, "The spare key is under the blue flowerpot.");
  await say(page, "I look for the key.");

  await page.goto("/#/settings/meaning");
  await expect(state(page)).toHaveAttribute("data-meaning-state", "on");
  await expect(section(page).getByText(/Before the last reply it took \d+ thousandths of a second/)).toBeVisible();
  // It survives a reload: the choice is saved, not only shown.
  await page.reload();
  await expect(onOff(page)).toBeChecked();
  await more(page);
  await expect(section(page).getByLabel("What does the reading")).toHaveValue("connection");
});

test("changes made one straight after another end as they were chosen, even when the first answer comes back last", async ({ page, request }) => {
  await ensureConnected(request);
  // The answer to the first change is held back until the others have been made and answered.
  let first = true;
  await page.route("**/api/meaning", async (route) => {
    if (route.request().method() !== "PUT" || !first) return route.continue();
    first = false;
    const answer = await route.fetch();
    await new Promise((done) => setTimeout(done, 1200));
    await route.fulfill({ response: answer });
  });
  await page.goto("/#/settings/meaning");
  await more(page);
  await section(page).getByLabel("What does the reading").selectOption("connection");
  await section(page).getByLabel("Which connection").selectOption({ label: "Stand-in" });
  await onOff(page).check();
  // Long enough for the held answer to have landed.
  await page.waitForTimeout(2000);
  await expect(onOff(page)).toBeChecked();
  await expect(section(page).getByLabel("Which connection")).not.toHaveValue("");
  await expect(state(page)).toHaveAttribute("data-meaning-state", /starting|on/);
  const kept = await json<MeaningStatus>(await request.get("/api/meaning"));
  expect(kept.job.enabled).toBe(true);
  expect(kept.job.engine).toBe("connection");
  expect(kept.job.connectionId).not.toBeNull();
});

test("the Memory page's search box finds a note that has none of the words typed", async ({ page, request }) => {
  await ensureConnected(request);
  const app = await json<{ connections: { id: number; name: string }[] }>(await request.get("/api/state"));
  const standIn = app.connections.find((c) => c.name === "Stand-in")!;
  const { worldId } = await openStory(page, request);
  await say(page, "The neighbour keeps a terrier called Pip. The kettle is blue. The gate squeaks at night. The shed roof leaks. The lamp on the stairs flickers.");

  await page.goto(`/#/world/${worldId}/memory`);
  await expect(page.getByRole("heading", { name: "Memory", level: 1 })).toBeVisible();
  const box = page.getByPlaceholder("Search the notes");
  const close = page.locator("section", { has: page.getByRole("heading", { name: "Close in meaning" }) });

  // Switched off, the box goes by words alone: nothing has the word "hound".
  await box.fill("hound");
  await expect(page.getByText("No notes match what you asked for.")).toBeVisible();
  await expect(close).toHaveCount(0);

  // Switched on, the note about the terrier is found under its own heading.
  await json(await request.put("/api/meaning", { data: { enabled: true, engine: "connection", builtinModel: "", connectionId: standIn.id, connectionModel: "" } }));
  await box.fill("that hound");
  await expect(close.locator(".fact")).toHaveCount(1);
  await expect(close.locator(".fact")).toContainText("The neighbour keeps a terrier called Pip.");
  await expect(page.getByText("No note has those words.")).toBeVisible();

  // A word that is in a note finds it the old way, and it is not listed twice.
  await box.fill("terrier");
  await expect(page.locator(".memory-list .fact", { hasText: "terrier" })).toHaveCount(1);
  await expect(close).toHaveCount(0);
});
