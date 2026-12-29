import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import type { PersonVoices, VoicesView } from "../../src/shared/voice.ts";
import { composer, ensureConnected, json, openElse, openStory, replies } from "./helpers.ts";

// Reading a story aloud, as a player meets it. The voice is the pretend one,
// which hums and asks no service anything, so no test ever reaches a real
// voice service or costs a thing.

const section = (page: Page) => page.locator("section", { has: page.getByRole("heading", { name: "Voices", exact: true }) });
const state = (page: Page) => section(page).locator("[data-voices-state]");
const listens = (page: Page) => page.getByRole("button", { name: "Listen from here" });
const rows = (page: Page) => replies(page).first().locator(".beat");
const lit = (page: Page) => page.locator(".beat[data-speaking]");

/** Sets up the pretend voice without the screen: a service, the Narrator's voice, and the switch. */
async function voicesOn(request: APIRequestContext): Promise<number> {
  const made = await json<VoicesView>(await request.post("/api/voices/services", { data: { name: "Hum", kind: "pretend", baseUrl: "", apiKey: "", model: "" } }));
  const id = made.services.at(-1)!.id;
  await json(await request.put("/api/voices", { data: { enabled: true, narrator: { service: id, voice: "low", label: "Low hum" } } }));
  return id;
}

/** Writes words of our own in place of the reply's, the way a player edits one. */
async function rewrite(page: Page, text: string): Promise<void> {
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("textbox", { name: "Edit the text" }).fill(text);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("textbox", { name: "Edit the text" })).toBeHidden();
}

/** Presses the word at the corner of a row, as a player with a mouse does: onto the row first, then the word. */
async function press(row: Locator, name: "Listen from here" | "Stop reading aloud"): Promise<void> {
  await row.hover();
  await row.getByRole("button", { name }).click();
}

/** Everything the page asked to have read, as it was sent. */
function watchSpeak(page: Page): { body: unknown }[] {
  const sent: { body: unknown }[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && /\/speak$/.test(new URL(req.url()).pathname)) sent.push({ body: req.postDataJSON() as unknown });
  });
  return sent;
}

/** Keeps a list, in the page, of which row was lit each time that changed. -1 is none. */
async function watchRows(page: Page): Promise<() => Promise<number[]>> {
  await page.evaluate(() => {
    const seen: number[] = [];
    (window as unknown as { litRows: number[] }).litRows = seen;
    const look = (): void => {
      const all = [...document.querySelectorAll('article[aria-label="Narrator"] .beat')];
      const at = all.findIndex((r) => r.hasAttribute("data-speaking"));
      if (seen.at(-1) !== at) seen.push(at);
    };
    new MutationObserver(look).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-speaking"] });
    look();
  });
  return () => page.evaluate(() => (window as unknown as { litRows: number[] }).litRows);
}

test.afterEach(async ({ request }) => {
  // Back to how a new install has it: off, no voice, no voice service.
  const view = await json<VoicesView>(await request.put("/api/voices", { data: { enabled: false, narrator: null, speed: 1, auto: false, autoLimit: 20_000, readOn: false } }));
  for (const s of view.services) await json(await request.delete(`/api/voices/services/${s.id}`));
});

test("voices are off to begin with: a play button says so and leads to Settings, and nothing is sent", async ({ page, request }) => {
  const sent = watchSpeak(page);
  await openStory(page, request);
  await expect(rows(page)).not.toHaveCount(0);
  // The button is on every row without pointing at anything, and pressed it says what is missing.
  await expect(listens(page)).toHaveCount(await rows(page).count());
  await expect(listens(page).first()).toBeVisible();
  await expect(listens(page).first()).toHaveCSS("opacity", "1");
  await listens(page).first().click();
  const told = rows(page).first().getByRole("status");
  await expect(told).toContainText("Reading aloud is not switched on yet.");
  await listens(page).first().click();
  await expect(told).toHaveCount(0);
  await listens(page).first().click();
  await told.getByRole("link", { name: "Set up a voice" }).click();
  await expect(state(page)).toHaveAttribute("data-voices-state", "off");
  await expect(state(page)).toContainText("Off.");
  await expect(state(page)).toContainText("Nothing is read and nothing is sent.");
  await expect(section(page).getByRole("checkbox", { name: /Read stories aloud/ })).not.toBeChecked();
  await expect(section(page).getByText("None yet.")).toBeVisible();
  expect(sent).toHaveLength(0);
});

test("a voice is set up in Settings: a voice service, the Narrator's voice, then the switch", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/voices");

  // Switched on with nothing set up, it says what is missing and stays unable to read.
  await section(page).getByRole("checkbox", { name: /Read stories aloud/ }).check();
  await expect(state(page)).toHaveAttribute("data-voices-state", "waiting");
  await expect(state(page)).toContainText("No voice service is set up yet.");

  await section(page).getByRole("button", { name: "Add a voice service" }).click();
  const form = page.getByRole("dialog", { name: "Add a voice service" });
  await form.getByLabel("What kind of voice service").selectOption("pretend");
  await form.getByLabel(/^Name/).fill("Hum");
  // The pretend voice has no address, key or model to give.
  await expect(form.getByLabel(/^Key/)).toHaveCount(0);
  await form.getByRole("button", { name: "Test it" }).click();
  await expect(form.getByText(/offers 3 voices/)).toBeVisible();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await expect(section(page).locator('[data-voice-service="Hum"]')).toContainText("A pretend voice");
  await expect(state(page)).toContainText("No voice is picked for the Narrator yet.");

  const narrator = section(page).getByRole("group", { name: "The Narrator's voice" });
  await narrator.getByLabel("Read by").selectOption({ label: "Hum" });
  await narrator.getByRole("combobox", { name: "Voice", exact: true }).selectOption("low");
  await expect(state(page)).toHaveAttribute("data-voices-state", "ready");
  await expect(state(page)).toContainText("On.");
  await expect(section(page).locator('[data-voice-service="Hum"]')).toContainText("Narrator");

  // "Hear it" plays the voice and ends by itself.
  await narrator.getByRole("button", { name: "Hear it" }).click();
  await expect(narrator.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(narrator.getByRole("button", { name: "Hear it" })).toBeVisible();

  await section(page).getByLabel("How fast").selectOption("1.25");
  // It is all saved, not only shown.
  await page.reload();
  await expect(state(page)).toHaveAttribute("data-voices-state", "ready");
  await expect(section(page).getByRole("group", { name: "The Narrator's voice" }).getByRole("combobox", { name: "Voice", exact: true })).toHaveValue("low");
  await expect(section(page).getByLabel("How fast")).toHaveValue("1.25");

  // And now a press on any row of a reply reads it.
  await openStory(page, request);
  await expect(listens(page)).toHaveCount(await rows(page).count());
});

test("Listen reads from that line to the end of the reply, a row at a time, and sends no words", async ({ page, request }) => {
  await voicesOn(request);
  const sent = watchSpeak(page);
  await openStory(page, request);
  await rewrite(page, 'The kettle clicks off.\n\n[Sarah] "You\'re late."\n\n[Sarah] "Sit down."\n\nShe does not turn round.');
  await expect(rows(page)).toHaveCount(3);
  const seen = await watchRows(page);

  // From the second row: it is read, then the third, and then it is over. The first is never read.
  await press(rows(page).nth(1), "Listen from here");
  await expect.poll(seen).toEqual([-1, 1, 2, -1]);
  await expect(lit(page)).toHaveCount(0);
  await expect(page.locator(".transcript-inner")).not.toHaveAttribute("data-speaking", "");

  // What was sent names a reply and a paragraph in it by number. No word of the story is in it.
  expect(sent.length).toBe(3);
  for (const { body } of sent) {
    expect(Object.keys(body as object).sort()).toEqual(["block", "message", "part"]);
    for (const value of Object.values(body as object)) expect(typeof value).toBe("number");
  }
  expect(sent.map((s) => (s.body as { block: number }).block)).toEqual([1, 2, 3]);
});

test("Stop ends the reading, Listen on another line moves it there, and leaving the story ends it", async ({ page, request }) => {
  await voicesOn(request);
  const sent = watchSpeak(page);
  await openStory(page, request);
  // A first row long enough to still be going when the next press comes.
  const long = Array.from({ length: 14 }, (_, i) => `Paragraph ${i + 1} of the rain on the roof.`).join("\n\n");
  await rewrite(page, `${long}\n\n[Sarah] "Sit down."\n\n${long}`);
  await expect(rows(page)).toHaveCount(3);

  await press(rows(page).nth(0), "Listen from here");
  await expect(rows(page).nth(0)).toHaveAttribute("data-speaking", "");
  // The row being read says Stop, and stays bright while the rest of the story steps back.
  await expect(rows(page).nth(0).getByRole("button", { name: "Stop reading aloud" })).toBeVisible();
  await expect(page.locator(".transcript-inner")).toHaveAttribute("data-speaking", "");

  await press(rows(page).nth(0), "Stop reading aloud");
  await expect(lit(page)).toHaveCount(0);
  const afterStop = sent.length;

  // From the third row; then the second is pressed and the reading moves there.
  await press(rows(page).nth(2), "Listen from here");
  await expect(rows(page).nth(2)).toHaveAttribute("data-speaking", "");
  await press(rows(page).nth(1), "Listen from here");
  await expect(rows(page).nth(1)).toHaveAttribute("data-speaking", "");
  await expect(lit(page)).toHaveCount(1);
  // Nothing was asked for in the quiet between: stopped means stopped.
  expect(sent.slice(afterStop).every((s) => (s.body as { block: number }).block >= 14)).toBe(true);

  // Leaving the story's words for another page ends it.
  await expect(rows(page).nth(2)).toHaveAttribute("data-speaking", "");
  await openElse(page, "Memory");
  const whenLeft = sent.length;
  await page.waitForTimeout(900);
  expect(sent.length).toBe(whenLeft);
});

test("a new reply being written ends the reading", async ({ page, request }) => {
  await voicesOn(request);
  await openStory(page, request);
  const long = Array.from({ length: 14 }, (_, i) => `Paragraph ${i + 1} of the rain on the roof.`).join("\n\n");
  await rewrite(page, long);
  await press(rows(page).nth(0), "Listen from here");
  await expect(lit(page)).toHaveCount(1);

  await composer(page).fill("I hang my coat up.");
  await composer(page).press("Enter");
  await expect(page.getByRole("button", { name: "Another version" })).toBeVisible();
  await expect(lit(page)).toHaveCount(0);
  // The new reply can be listened to once it is finished.
  await expect(replies(page).last().locator(".beat").first().getByRole("button", { name: "Listen from here" })).toHaveCount(1);
});

test("when a voice service lets a line down, the reading ends and says why in the service's own words", async ({ page, request }) => {
  await voicesOn(request);
  await openStory(page, request);
  await rewrite(page, "The kettle clicks off.\n\nNobody pours it.\n\nShe does not turn round.");
  // The second paragraph is refused, the way a service refuses once its credits are gone.
  let asked = 0;
  await page.route("**/speak", async (route) => {
    asked++;
    if ((route.request().postDataJSON() as { block: number }).block === 1) {
      await route.fulfill({ status: 424, contentType: "application/json", body: JSON.stringify({ error: "Hum refused the key. It said: “This request exceeds your quota.” Check the key in Settings, under Voices." }) });
    } else await route.continue();
  });
  await press(rows(page).first(), "Listen from here");
  // It is said in the line the reading had got to, beside the button that was pressed, and only there.
  const notice = rows(page).first().getByRole("alert");
  await expect(notice).toContainText("Hum refused the key. It said: “This request exceeds your quota.”");
  await expect(page.locator(".listen-notice")).toHaveCount(0);
  await expect(lit(page)).toHaveCount(0);
  // It is not asked again by itself, and the third paragraph is never asked for.
  await page.waitForTimeout(700);
  expect(asked).toBe(2);
  await notice.getByRole("button", { name: "Dismiss" }).click();
  await expect(notice).toHaveCount(0);
});

test("a person is given a voice of their own on their page", async ({ page, request }) => {
  const service = await voicesOn(request);
  const story = await openStory(page, request);
  await page.goto(`/#/world/${story.worldId}/people`);
  await page.getByRole("button", { name: /Sarah/ }).click();
  const person = page.getByRole("dialog", { name: "Sarah", exact: true });
  await person.getByRole("tab", { name: "Voice" }).click();
  const voice = person.getByRole("group", { name: "Voice when read aloud" });
  await expect(voice.getByLabel("Read by")).toHaveValue("");
  await expect(voice.getByLabel("Read by").locator("option").first()).toHaveText("The Narrator's voice");
  await voice.getByLabel("Read by").selectOption({ label: "Hum" });
  await voice.getByRole("combobox", { name: "Voice", exact: true }).selectOption("high");
  await expect(voice.getByRole("button", { name: "Hear it" })).toBeVisible();

  // Saved as soon as it is picked, with the world.
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${story.worldId}`));
  const sarah = world.people.find((p) => p.name === "Sarah")!.id;
  const saved = async (): Promise<PersonVoices> => (await json<{ voices: PersonVoices }>(await request.get(`/api/worlds/${story.worldId}/voices`))).voices;
  await expect.poll(saved).toEqual({ [String(sarah)]: { service, voice: "high", label: "High hum" } });

  // Back to the Narrator's voice again.
  await voice.getByLabel("Read by").selectOption({ label: "The Narrator's voice" });
  await expect.poll(saved).toEqual({});
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("every row has its button without a tap first, with room for a finger, and a tap on it reads", async ({ page, request }) => {
    await voicesOn(request);
    await openStory(page, request);
    await rewrite(page, 'The kettle clicks off.\n\n[Sarah] "You\'re late."\n\nShe does not turn round.');
    const word = rows(page).nth(1).getByRole("button", { name: "Listen from here" });
    await expect(word).toBeVisible();
    const box = (await word.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    // The button stays inside the screen.
    expect(box.x + box.width).toBeLessThanOrEqual(390);

    const seen = await watchRows(page);
    await word.tap();
    await expect.poll(seen).toEqual([-1, 1, 2, -1]);
    // Nothing on the page is pushed sideways by it.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
