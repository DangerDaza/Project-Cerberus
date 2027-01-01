import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { SAMPLE_LINE, type VoicesView } from "../../src/shared/voice.ts";
import { fakeVoice, type FakeVoice } from "../helpers/fake-voice.ts";
import { json, throwAway } from "./helpers.ts";

// Custom voices, as a player meets them: the voices they made themselves,
// which Google keeps with their key. Google here is a stand-in on this
// machine that keeps, makes and deletes voices the way Google's own pages say
// it does. No test reaches Google, makes a real voice or costs a thing.

// The microphone is a pretend one that beeps, and the browser lets the page use it without asking.
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] }, permissions: ["microphone"] });

const KEY = "not-a-real-key-CUSTOMVOICE7Q";
const DAY = 24 * 60 * 60 * 1000;

const section = (page: Page) => page.locator("section", { has: page.getByRole("heading", { name: "Voices", exact: true }) });
const googleCard = (page: Page) => section(page).locator('[data-voice-service="Google"]');
const list = (page: Page) => page.getByRole("dialog", { name: "Custom voices on Google" });
const view = async (request: APIRequestContext): Promise<VoicesView> => json<VoicesView>(await request.get("/api/voices"));

let google: FakeVoice;
let serviceId = 0;

/** A plain sound file that holds a steady note for this many seconds. */
function note(seconds: number): Buffer {
  const rate = 8000;
  const samples = Math.round(rate * seconds);
  const out = Buffer.alloc(44 + samples * 2);
  out.write("RIFF", 0, "latin1");
  out.writeUInt32LE(36 + samples * 2, 4);
  out.write("WAVE", 8, "latin1");
  out.write("fmt ", 12, "latin1");
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36, "latin1");
  out.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) out.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / rate) * 6000), 44 + i * 2);
  return out;
}

const soundFile = (name: string, seconds: number) => ({ name, mimeType: "audio/wav", buffer: note(seconds) });

test.beforeEach(async ({ request }) => {
  google = await fakeVoice({
    key: KEY,
    customVoices: [
      { id: "voice_mara01", type: "prompted", display_name: "Mara, low and dry", expire_time: new Date(Date.now() + 300 * DAY).toISOString() },
      // One that runs out soon, as a voice made eleven and a half months ago does.
      { id: "voice_tom02", type: "replicated", display_name: "Tom", expire_time: new Date(Date.now() + 11.5 * DAY).toISOString() },
      // One that comes with the service, which Google lists among the rest when asked for everything.
      { id: "Kore", type: "prebuilt", display_name: "Kore" },
    ],
  });
  const made = await json<VoicesView>(await request.post("/api/voices/services", { data: { name: "Google", kind: "google", baseUrl: google.url, apiKey: KEY, model: "" } }));
  serviceId = made.services.at(-1)!.id;
});

test.afterEach(async ({ request }) => {
  // Back to how a new install has it: off, no voice, no voice service.
  const after = await json<VoicesView>(await request.put("/api/voices", { data: { enabled: false, narrator: null, speed: 1, auto: false, autoLimit: 20_000, readOn: false } }));
  for (const s of after.services) await json(await request.delete(`/api/voices/services/${s.id}`));
  await google.close();
});

async function openList(page: Page): Promise<void> {
  await page.goto("/#/settings/voices");
  await googleCard(page).getByRole("button", { name: "Custom voices" }).click();
  await expect(list(page).locator("[data-custom-voices]")).toHaveAttribute("data-custom-voices", "listed");
}

test("voices made with the same key are listed with when each runs out, and come first wherever a voice is picked", async ({ page, request }) => {
  await openList(page);
  const mara = list(page).locator('[data-custom-voice="Mara, low and dry"]');
  const tom = list(page).locator('[data-custom-voice="Tom"]');
  await expect(list(page).locator("[data-custom-voice]")).toHaveCount(2);
  await expect(mara).toContainText("From a description");
  await expect(mara).toContainText(/Kept until .*20\d\d/);
  await expect(tom).toContainText("From a recording");
  // A voice with under a month left says so plainly.
  await expect(tom).toContainText(/Runs out on .+, in 12 days/);
  await expect(list(page).locator("[data-custom-voices-count]")).toHaveText("2 of the 200 that Google keeps for one key.");
  await expect(list(page)).toContainText("a voice made in another program with the same key is here too");

  // "Hear it" has the voice read the one fixed sentence, and nothing else.
  await mara.getByRole("button", { name: "Hear it" }).click();
  await expect.poll(() => google.texts()).toEqual([SAMPLE_LINE]);
  expect(JSON.stringify(google.spoken()[0]!.body)).toContain("voice_mara01");
  await list(page).getByRole("button", { name: "Done" }).click();
  await expect(list(page)).toBeHidden();

  // In the Narrator's picker they stand first, under a heading of their own, before the thirty that come with the service.
  const narrator = section(page).getByRole("group", { name: "The Narrator's voice" });
  await narrator.getByRole("combobox", { name: "Read by" }).selectOption({ label: "Google" });
  const voices = narrator.getByRole("combobox", { name: "Voice", exact: true });
  await expect(voices.locator('optgroup[label="Your custom voices"] option')).toHaveText(["Mara, low and dry, made from a description", "Tom, made from a recording"]);
  await expect(voices.locator('optgroup[label="The voices that come with it"] option')).toHaveCount(30);
  await voices.selectOption("voice_mara01");
  await expect.poll(async () => (await view(request)).job.narrator).toEqual({ service: serviceId, voice: "voice_mara01", label: "Mara, low and dry" });
  await expect(googleCard(page)).toContainText("Narrator");

  // The key went to the stand-in in the place Google reads it from, and is nowhere on the page.
  expect(google.requests.every((r) => r.headers["x-goog-api-key"] === KEY)).toBe(true);
  expect(await page.content()).not.toContain(KEY);
});

test("a voice is made from a description, heard, kept, and is there to pick at once", async ({ page }) => {
  await openList(page);
  await list(page).getByRole("button", { name: "Make one from a description" }).click();
  const form = page.getByRole("dialog", { name: "Make a voice from a description" });
  const make = form.getByRole("button", { name: "Make the voice" });
  // Nothing is asked of Google until there is a name and a description.
  await expect(make).toBeDisabled();
  await form.getByLabel("Name").fill("Old ferryman");
  await expect(make).toBeDisabled();
  await form.getByLabel("How it should sound").fill("A man in his sixties, low and gravelly, with a slow river accent.");
  await expect(form).toContainText("What you type here goes to Google, and nothing else does.");
  await make.click();

  const made = form.locator("[data-voice-made]");
  await expect(made).toHaveAttribute("data-voice-made", "Old ferryman");
  await expect(made).toContainText("“Old ferryman” is made, and Google keeps it for you.");
  // Google's own sample is there to hear, as sound the page holds: nothing more is asked for it.
  await expect(made.getByLabel("How Old ferryman sounds")).toHaveAttribute("src", /^blob:/);
  expect(google.texts()).toEqual([]);
  expect(google.requests.filter((r) => r.method === "POST").at(-1)!.body).toEqual({
    store: true,
    voice: { model: "gemini-3.8-flash-tts", type: "prompted", display_name: "Old ferryman", prompted: { input: "A man in his sixties, low and gravelly, with a slow river accent." } },
  });

  await made.getByRole("button", { name: "Keep it" }).click();
  await expect(list(page).locator("[data-custom-voice]")).toHaveCount(3);
  await expect(list(page).locator('[data-custom-voice="Old ferryman"]')).toContainText("From a description");
  await expect(list(page).locator("[data-custom-voices-count]")).toHaveText("3 of the 200 that Google keeps for one key.");
  await list(page).getByRole("button", { name: "Done" }).click();

  // The picker behind knows of it without the page being loaded again.
  const narrator = section(page).getByRole("group", { name: "The Narrator's voice" });
  await narrator.getByRole("combobox", { name: "Read by" }).selectOption({ label: "Google" });
  await expect(narrator.getByRole("combobox", { name: "Voice", exact: true }).locator('optgroup[label="Your custom voices"] option')).toHaveCount(3);
});

test("a voice that was made and is not wanted is deleted again, and the description stays to try once more", async ({ page }) => {
  await openList(page);
  await list(page).getByRole("button", { name: "Make one from a description" }).click();
  const form = page.getByRole("dialog", { name: "Make a voice from a description" });
  await form.getByLabel("Name").fill("Clerk");
  await form.getByLabel("How it should sound").fill("A tired young clerk.");
  await form.getByRole("button", { name: "Make the voice" }).click();
  await expect(form.locator("[data-voice-made]")).toBeVisible();
  expect(google.custom().map((v) => v.display_name)).toContain("Clerk");

  await form.getByRole("button", { name: "Not this one, delete it" }).click();
  await expect(form).toContainText("That one is deleted. Change the description and try again, or go back.");
  await expect(form.getByLabel("How it should sound")).toHaveValue("A tired young clerk.");
  await expect(form.getByLabel("Name")).toHaveValue("Clerk");
  expect(google.custom().map((v) => v.display_name)).not.toContain("Clerk");

  // When Google will not make one, it says why in Google's own words, and the form stays as it was.
  google.failNext(429, JSON.stringify({ error: { code: 429, message: "The project exceeded its active stored voice quota.", status: "RESOURCE_EXHAUSTED" } }));
  await form.getByRole("button", { name: "Make the voice" }).click();
  await expect(form.getByRole("alert")).toContainText("Google says its limit is reached for now. It said: “The project exceeded its active stored voice quota.”");
  await expect(form.getByLabel("How it should sound")).toHaveValue("A tired young clerk.");
  await form.getByRole("button", { name: "Back" }).click();
  await throwAway(page);
  await expect(list(page).locator("[data-custom-voice]")).toHaveCount(2);
});

test("a voice is made from a recording only with whose voice it is ticked, the agreement recorded, and both of a fit length", async ({ page }) => {
  await openList(page);
  await list(page).getByRole("button", { name: "Make one from a recording" }).click();
  const form = page.getByRole("dialog", { name: "Make a voice from a recording" });
  const make = form.getByRole("button", { name: "Make the voice" });
  const sample = form.getByRole("group", { name: "The voice: the recording" });
  const agreed = form.getByRole("group", { name: "The agreement: the recording" });

  // The sentence that is said to agree is Google's, shown in full.
  await expect(form.locator(".custom-voice-consent")).toHaveText("I am the owner of this voice and I consent to Google using this voice to create a synthetic voice model.");
  await expect(form).toContainText("Never anyone else's");
  await expect(make).toBeDisabled();

  // A recording that is too short is turned away, with how long it was.
  await form.getByLabel("The voice: a sound file").setInputFiles(soundFile("too-short.wav", 4));
  await expect(sample.getByRole("alert")).toHaveText("That lasts 4 seconds. It should last at least 10.");
  await expect(sample).toHaveAttribute("data-clip", "empty");
  // Something that is no sound at all is turned away too.
  await form.getByLabel("The voice: a sound file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("These are only some words.") });
  await expect(sample.getByRole("alert")).toContainText("That could not be opened as sound.");

  await form.getByLabel("The voice: a sound file").setInputFiles(soundFile("me-reading.wav", 12));
  await expect(sample).toHaveAttribute("data-clip", "taken");
  await expect(sample).toContainText("12 seconds");

  // The agreement is recorded here, with the microphone.
  await agreed.getByRole("button", { name: "Record", exact: true }).click();
  await expect(agreed).toHaveAttribute("data-clip", "recording");
  await expect(agreed.getByRole("button", { name: /^Stop \([3-9] s\)$/ })).toBeVisible({ timeout: 15_000 });
  await agreed.getByRole("button", { name: /^Stop/ }).click();
  await expect(agreed).toHaveAttribute("data-clip", "taken");

  await form.getByLabel("Name").fill("My own voice");
  // Both recordings and a name are there. Without the tick, nothing can be sent.
  await expect(make).toBeDisabled();
  expect(google.requests.filter((r) => r.method === "POST")).toHaveLength(0);
  await form.getByRole("checkbox", { name: /This is my own voice, or the voice of an adult who is here with me and agrees to it/ }).check();
  await make.click();

  const made = form.locator("[data-voice-made]");
  await expect(made).toContainText("“My own voice” is made, and Google keeps it for you.");
  const sent = google.requests.filter((r) => r.method === "POST").at(-1)!.body as { store: boolean; voice: { type: string; display_name: string; replicated: Record<string, { mime_type: string; data: string }> } };
  expect(sent.store).toBe(true);
  expect(sent.voice).toMatchObject({ type: "replicated", display_name: "My own voice" });
  // Each went as a plain sound file of one channel, 24,000 samples a second, 16 bits each: the form Google asks for.
  for (const clip of [sent.voice.replicated.source_audio!, sent.voice.replicated.consent_audio!]) {
    expect(clip.mime_type).toBe("audio/wav");
    const bytes = Buffer.from(clip.data, "base64");
    expect(bytes.subarray(0, 4).toString("latin1")).toBe("RIFF");
    expect(bytes.readUInt16LE(22)).toBe(1);
    expect(bytes.readUInt32LE(24)).toBe(24000);
    expect(bytes.readUInt16LE(34)).toBe(16);
  }
  const seconds = (clip: { data: string }): number => (Buffer.from(clip.data, "base64").length - 44) / 48000;
  expect(seconds(sent.voice.replicated.source_audio!)).toBeCloseTo(12, 0);
  expect(seconds(sent.voice.replicated.consent_audio!)).toBeGreaterThan(2);

  // Google sends no sample for such a voice, so "Hear it" reads the fixed sentence in it.
  await made.getByRole("button", { name: "Hear it" }).click();
  await expect.poll(() => google.texts()).toEqual([SAMPLE_LINE]);
  await made.getByRole("button", { name: "Keep it" }).click();
  await expect(list(page).locator('[data-custom-voice="My own voice"]')).toContainText("From a recording");
});

test("when Google finds the two recordings are not of one person, no voice is made and it says so", async ({ page, request }) => {
  await google.close();
  google = await fakeVoice({ key: KEY, refuseConsent: true });
  await json(await request.put(`/api/voices/services/${serviceId}`, { data: { name: "Google", kind: "google", baseUrl: google.url, apiKey: KEY, model: "" } }));
  await openList(page);
  await expect(list(page)).toContainText("None yet.");
  await list(page).getByRole("button", { name: "Make one from a recording" }).click();
  const form = page.getByRole("dialog", { name: "Make a voice from a recording" });
  await form.getByRole("checkbox", { name: /This is my own voice/ }).check();
  await form.getByLabel("The voice: a sound file").setInputFiles(soundFile("me-reading.wav", 12));
  await form.getByLabel("The agreement: a sound file").setInputFiles(soundFile("someone-else.wav", 5));
  await form.getByLabel("Name").fill("Not me");
  await form.getByRole("button", { name: "Make the voice" }).click();
  await expect(form.getByRole("alert")).toContainText("Google would not take the request. It said: “The consent audio does not match the reference speaker.”");
  expect(google.custom()).toHaveLength(0);
  // What was recorded is still there to try again with.
  await expect(form.getByRole("group", { name: "The voice: the recording" })).toHaveAttribute("data-clip", "taken");
});

test("deleting a voice asks first, says it cannot be had back, and leaves the Narrator without the voice it was read in", async ({ page, request }) => {
  await json(await request.put("/api/voices", { data: { enabled: true, narrator: { service: serviceId, voice: "voice_mara01", label: "Mara, low and dry" } } }));
  await openList(page);
  const mara = list(page).locator('[data-custom-voice="Mara, low and dry"]');
  await expect(mara).toContainText("Narrator");

  await mara.getByRole("button", { name: "Delete" }).click();
  const ask = page.getByRole("dialog", { name: "Delete Mara, low and dry?" });
  await expect(ask).toContainText("Google stops keeping this voice, and it cannot be had back.");
  await expect(ask).toContainText("It is gone for every program that uses the same key, not only for Cerberus.");
  await expect(ask).toContainText("A voice made again from the same description may not sound the same.");
  await expect(ask).toContainText("The Narrator is read in it, and will have no voice until you pick another.");
  // Turning away deletes nothing.
  await ask.getByRole("button", { name: "Keep it" }).click();
  await expect(list(page).locator("[data-custom-voice]")).toHaveCount(2);
  expect(google.custom().filter((v) => v.type !== "prebuilt")).toHaveLength(2);

  await mara.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Delete Mara, low and dry?" }).getByRole("button", { name: "Delete the voice" }).click();
  await expect(list(page).locator("[data-custom-voice]")).toHaveCount(1);
  await expect(list(page).locator('[data-custom-voice="Tom"]')).toBeVisible();
  expect(google.custom().map((v) => v.id)).toEqual(["voice_tom02", "Kore"]);
  expect((await view(request)).job.narrator).toBeNull();
  await list(page).getByRole("button", { name: "Done" }).click();
  await expect(section(page).locator("[data-voices-state]")).toContainText("No voice is picked for the Narrator yet.");
});
