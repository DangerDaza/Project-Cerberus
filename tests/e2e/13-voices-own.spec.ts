import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { VoicesView } from "../../src/shared/voice.ts";
import { atRest, json, openStory, replies } from "./helpers.ts";

// Cerberus's own voice, as a player meets it. The engine behind it here is a
// stand-in that hums and writes a few small files (scripts/e2e-server.mjs
// names it), so nothing is downloaded from anywhere and the real model is
// never run by these tests.

const section = (page: Page) => page.locator("section", { has: page.getByRole("heading", { name: "Voices", exact: true }) });
const card = (page: Page) => section(page).locator("[data-own-voice]");
const state = (page: Page) => section(page).locator("[data-voices-state]");
const rows = (page: Page) => replies(page).first().locator(".beat");

const view = async (request: APIRequestContext): Promise<VoicesView> => json<VoicesView>(await request.get("/api/voices"));

/** Downloads it without the screen, the way the button under what its makers forbid does. */
async function downloaded(request: APIRequestContext): Promise<VoicesView> {
  await json(await request.post("/api/voices/builtin/fetch", { data: { agreed: true } }));
  await expect.poll(async () => (await view(request)).builtin.downloaded, { timeout: 15_000 }).toBe(true);
  return view(request);
}

async function press(row: Locator, name: "Listen from here" | "Stop reading aloud"): Promise<void> {
  await row.hover();
  await row.getByRole("button", { name }).click();
}

test.afterEach(async ({ request }) => {
  // Back to how a new install has it: the voice not on the PC, voices off, no voice, no voice service.
  await expect.poll(async () => (await view(request)).builtin.fetching, { timeout: 15_000 }).toBeNull();
  await json(await request.delete("/api/voices/builtin"));
  const after = await json<VoicesView>(await request.put("/api/voices", { data: { enabled: false, narrator: null, speed: 1, auto: false, autoLimit: 20_000, readOn: false } }));
  for (const s of after.services) await json(await request.delete(`/api/voices/services/${s.id}`));
});

test("it is offered in Settings, and nothing is downloaded until the button under what its makers forbid is pressed", async ({ page, request }) => {
  await page.goto("/#/settings/voices");
  await expect(card(page)).toHaveAttribute("data-own-voice", "not-here");
  await expect(card(page)).toContainText("Cerberus's own voice");
  await expect(card(page)).toContainText("Free, no key");
  await expect(card(page)).toContainText("Not on this PC yet. About 263 MB to download.");
  await expect(card(page)).toContainText("only when you ask for them here");
  await expect(state(page)).toHaveAttribute("data-voices-state", "off");

  // The button opens what it is and what it may not be used for. Turning away from that downloads nothing.
  await card(page).getByRole("button", { name: "Download the voice (263 MB)" }).click();
  const ask = page.getByRole("dialog", { name: "Download Cerberus's own voice?" });
  await expect(ask).toContainText("Supertonic, a small model made by Supertone");
  await expect(ask).toContainText("downloaded once from huggingface.co");
  await expect(ask.locator("ol li")).toHaveCount(13);
  await expect(ask.locator("ol li").nth(6)).toHaveText("to pass as a real person without their consent");
  await expect(ask.getByRole("link", { name: "the licence itself" })).toHaveAttribute("href", "https://huggingface.co/Supertone/supertonic/blob/main/LICENSE");
  await ask.getByRole("button", { name: "Not now" }).click();
  await expect(ask).toBeHidden();
  await expect(card(page)).toHaveAttribute("data-own-voice", "not-here");
  expect((await view(request)).builtin).toMatchObject({ downloaded: false, fetching: null, error: "" });

  // Pressed under what was read, it downloads, says how far it has got, and is then on the PC.
  await card(page).getByRole("button", { name: "Download the voice (263 MB)" }).click();
  await ask.getByRole("button", { name: "I have read this. Download the voice" }).click();
  await expect(ask).toBeHidden();
  await expect(card(page)).toHaveAttribute("data-own-voice", "downloading");
  await expect(card(page).getByRole("status")).toContainText(/Downloading: \d+ of \d+ MB\./);
  await expect(card(page)).toHaveAttribute("data-own-voice", "here", { timeout: 15_000 });
  await expect(card(page)).toContainText("On this PC. Ten voices, English only.");

  // The Narrator, who had no voice, is given its first one. Nothing is switched on by the download.
  await expect(card(page)).toContainText("Narrator");
  const narrator = section(page).getByRole("group", { name: "The Narrator's voice" });
  await expect(narrator.getByLabel("Read by")).toContainText("Cerberus's own voice");
  await expect(narrator.getByRole("combobox", { name: "Voice", exact: true })).toHaveValue("F1");
  await expect(narrator.getByRole("combobox", { name: "Voice", exact: true }).locator("option")).toContainText(["Woman 1", "Woman 5", "Man 1", "Man 5"]);
  await expect(state(page)).toHaveAttribute("data-voices-state", "off");
  await expect(section(page).getByRole("checkbox", { name: /Read stories aloud/ })).not.toBeChecked();

  // It can be tried, which has it read one line and says how fast that went.
  await card(page).getByRole("button", { name: "Try it" }).click();
  await expect(card(page).getByText(/^It works\. A line that lasts 0\.5 s was ready in/)).toBeVisible();

  // "Hear it" plays it and ends by itself.
  await narrator.getByRole("button", { name: "Hear it" }).click();
  await expect(narrator.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(narrator.getByRole("button", { name: "Hear it" })).toBeVisible();

  // It has its own card, and is not one of the kinds added by hand.
  await expect(section(page).locator("[data-voice-service]")).toHaveCount(0);
  await section(page).getByRole("button", { name: "Add a voice service" }).click();
  const form = page.getByRole("dialog", { name: "Add a voice service" });
  await expect(form.getByLabel("What kind of voice service").locator("option")).toHaveText([
    "ElevenLabs",
    "Google's Gemini voices",
    "A voice program or service that answers the OpenAI way",
    "A pretend voice",
  ]);
  await form.getByRole("button", { name: "Cancel" }).click();

  // It is all still so after the page is loaded again.
  await atRest(page);
  await page.reload();
  await expect(card(page)).toHaveAttribute("data-own-voice", "here");
});

test("a story is read in it, a row at a time", async ({ page, request }) => {
  await downloaded(request);
  await json(await request.put("/api/voices", { data: { enabled: true } }));
  const heard: string[] = [];
  page.on("response", (res) => {
    if (/\/speak$/.test(new URL(res.url()).pathname) && res.status() === 200) heard.push(res.headers()["content-type"] ?? "");
  });
  await openStory(page, request);
  await expect(rows(page)).not.toHaveCount(0);
  const count = await rows(page).count();

  await press(rows(page).first(), "Listen from here");
  await expect(rows(page).first()).toHaveAttribute("data-speaking", "");
  // It reads to the end of the reply and stops by itself.
  await expect(page.locator(".beat[data-speaking]")).toHaveCount(0, { timeout: 20_000 });
  expect(heard.length).toBeGreaterThanOrEqual(count);
  expect(new Set(heard)).toEqual(new Set(["audio/wav"]));
});

test("it is removed from the PC with its own button, after asking", async ({ page, request }) => {
  await downloaded(request);
  await page.goto("/#/settings/voices");
  await expect(card(page)).toHaveAttribute("data-own-voice", "here");

  await card(page).getByRole("button", { name: "Remove" }).click();
  const ask = page.getByRole("dialog", { name: "Remove Cerberus's own voice from this PC?" });
  await expect(ask).toContainText("The Narrator will have no voice until you pick another.");
  await ask.getByRole("button", { name: "Keep it" }).click();
  await expect(card(page)).toHaveAttribute("data-own-voice", "here");

  await card(page).getByRole("button", { name: "Remove" }).click();
  await ask.getByRole("button", { name: "Remove the voice" }).click();
  await expect(card(page)).toHaveAttribute("data-own-voice", "not-here");
  await expect(section(page).getByRole("group", { name: "The Narrator's voice" })).toHaveCount(0);
  const after = await view(request);
  expect(after.builtin).toMatchObject({ downloaded: false, fetching: null });
  expect(after.services).toEqual([]);
  expect(after.job.narrator).toBeNull();
});
