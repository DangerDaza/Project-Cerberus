import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import type { VoicesView } from "../../src/shared/voice.ts";
import { composer, ensureConnected, finished, json, newStreet, openStory, replies, say, setNarratorModel } from "./helpers.ts";

// Reading a new reply by itself, and reading on from one reply into the next,
// as a player meets them. Both are off until switched on. The voice is the
// pretend one, which hums and asks no service anything, so no test ever
// reaches a real voice service or costs a thing.

const section = (page: Page) => page.locator("section", { has: page.getByRole("heading", { name: "Voices", exact: true }) });
const state = (page: Page) => section(page).locator("[data-voices-state]");
const lit = (page: Page) => page.locator(".beat[data-speaking]");
const notice = (page: Page) => page.locator(".listen-notice");

/** Sets up the pretend voice without the screen, with whatever else is switched on. */
async function voicesOn(request: APIRequestContext, more: { auto?: boolean; readOn?: boolean; autoLimit?: number } = {}): Promise<void> {
  const made = await json<VoicesView>(await request.post("/api/voices/services", { data: { name: "Hum", kind: "pretend", baseUrl: "", apiKey: "", model: "" } }));
  const id = made.services.at(-1)!.id;
  await json(await request.put("/api/voices", { data: { enabled: true, narrator: { service: id, voice: "low", label: "Low hum" }, ...more } }));
}

/** Presses the word at the corner of a row, as a player with a mouse does: onto the row first, then the word. */
async function press(row: Locator, name: "Listen from here" | "Stop reading aloud"): Promise<void> {
  await row.hover();
  await row.getByRole("button", { name }).click();
}

interface Asked {
  message: number;
  block: number;
  part: number;
}

/** Everything the page asked to have read, as it was sent. */
function watchSpeak(page: Page): Asked[] {
  const sent: Asked[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && /\/speak$/.test(new URL(req.url()).pathname)) sent.push(req.postDataJSON() as Asked);
  });
  return sent;
}

/** The replies that were read, in the order reading reached them, each once. */
const repliesRead = (sent: readonly Asked[]): number[] => sent.map((s) => s.message).filter((m, i, all) => i === 0 || all[i - 1] !== m);

/** Long enough for a reading that was going to start by itself to have started. */
const QUIET_MS = 900;

test.afterEach(async ({ request }) => {
  await setNarratorModel(request, "");
  // Back to how a new install has it: off, no voice, no voice service, nothing read without a press.
  const view = await json<VoicesView>(await request.put("/api/voices", { data: { enabled: false, narrator: null, speed: 1, auto: false, autoLimit: 20_000, readOn: false } }));
  for (const s of view.services) await json(await request.delete(`/api/voices/services/${s.id}`));
});

test("a new reply is not read by itself until that is switched on in Settings, and then it is, from its first line to its end", async ({ page, request }) => {
  await voicesOn(request);
  const sent = watchSpeak(page);
  await openStory(page, request);

  // Voices are on, but nothing was switched on beyond that: a new reply is written and nothing is read.
  await say(page, "I hang my coat up.");
  await page.waitForTimeout(QUIET_MS);
  expect(sent).toHaveLength(0);
  await expect(lit(page)).toHaveCount(0);
  const story = page.url();

  // Both switches are in Settings, off, and say what they do.
  await page.goto("/#/settings/voices");
  const auto = section(page).getByRole("checkbox", { name: /Read new replies by themselves/ });
  const readOn = section(page).getByRole("checkbox", { name: /Read on into the next reply/ });
  await expect(auto).not.toBeChecked();
  await expect(readOn).not.toBeChecked();
  // The limit is only asked about once there is something to limit.
  await expect(section(page).getByLabel("By itself, read at most")).toHaveCount(0);
  await auto.check();
  await expect(section(page).getByLabel("By itself, read at most")).toHaveValue("20000");
  await expect(section(page).getByLabel("By itself, read at most").locator("option")).toHaveText([
    "About 5 minutes (5,000 letters)",
    "About 20 minutes (20,000 letters)",
    "About an hour (50,000 letters)",
    "About 3 hours (150,000 letters)",
    "No limit",
  ]);
  await section(page).getByLabel("By itself, read at most").selectOption("50000");
  await expect(state(page)).toContainText("New replies are read by themselves.");
  // It is saved, not only shown.
  await expect.poll(async () => (await json<VoicesView>(await request.get("/api/voices"))).job).toMatchObject({ auto: true, autoLimit: 50000 });
  await page.reload();
  await expect(section(page).getByRole("checkbox", { name: /Read new replies by themselves/ })).toBeChecked();
  await expect(section(page).getByLabel("By itself, read at most")).toHaveValue("50000");
  await expect(section(page).getByRole("checkbox", { name: /Read on into the next reply/ })).not.toBeChecked();

  // Back in the story, the replies that are already there stay unread.
  await page.goto(story);
  await finished(page);
  await page.waitForTimeout(QUIET_MS);
  expect(sent).toHaveLength(0);

  // A reply asked for here is read once it is written: its own rows light up, one at a time, and then it is over.
  await say(page, "I put the kettle on.");
  const newest = replies(page).last();
  await expect(newest.locator(".beat[data-speaking]")).toHaveCount(1);
  await expect(page.locator(".transcript-inner")).toHaveAttribute("data-speaking", "");
  await expect(lit(page)).toHaveCount(0, { timeout: 15_000 });
  // Only that reply was asked for, from its first paragraph on, and by number alone.
  expect(repliesRead(sent)).toHaveLength(1);
  expect(sent[0]!.block).toBeLessThanOrEqual(1);
  expect(sent.map((s) => s.block)).toEqual([...sent.map((s) => s.block)].sort((a, b) => a - b));
  for (const body of sent) expect(Object.keys(body).sort()).toEqual(["block", "message", "part"]);
  expect(await newest.locator(".beat").count()).toBeGreaterThan(1);
  await expect(notice(page)).toHaveCount(0);

  // It is read once. Going to another page of the story and back does not read it again.
  const whenOver = sent.length;
  await page.keyboard.press("Tab");
  await expect(page.getByRole("navigation", { name: "Everything else" })).toBeVisible();
  await page.goBack();
  await finished(page);
  await page.waitForTimeout(QUIET_MS);
  expect(sent.length).toBe(whenOver);
});

test("a reply that stopped for a roll is read with what came of it, the words before the roll first", async ({ page, request }) => {
  await voicesOn(request, { auto: true });
  const sent = watchSpeak(page);
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "light" } }));
  await page.reload();
  await finished(page);
  const before = await replies(page).count();
  await say(page, "I slip out. This needs a roll: Dexterity (Stealth), hard.");
  await expect(replies(page)).toHaveCount(before + 2);
  await finished(page);
  await expect.poll(() => repliesRead(sent).length, { timeout: 15_000 }).toBe(2);
  await expect(lit(page)).toHaveCount(0, { timeout: 15_000 });
  const read = repliesRead(sent);
  expect(read).toHaveLength(2);
  expect(read[0]).toBeLessThan(read[1]!);
});

test("a reply this screen did not ask for is never read by itself: one that was already there, and one sent from elsewhere", async ({ page, request }) => {
  await voicesOn(request, { auto: true });
  const sent = watchSpeak(page);
  // The story's opening was written before this page opened.
  const story = await openStory(page, request);
  await page.waitForTimeout(QUIET_MS);
  expect(sent).toHaveLength(0);

  // A line sent from outside the page, as if from a phone while this window stands open.
  await json(await request.post(`/api/worlds/${story.worldId}/stories/${story.storyId}/send`, { data: { text: "Hello from elsewhere.", note: "" } }));
  await expect(page.locator(".msg-player-text")).toHaveText("Hello from elsewhere.");
  await finished(page);
  await expect(replies(page)).toHaveCount(2);
  await page.waitForTimeout(QUIET_MS);
  expect(sent).toHaveLength(0);
  await expect(lit(page)).toHaveCount(0);

  // The next one asked for here is read.
  await say(page, "I answer the door.");
  await expect(replies(page).last().locator(".beat[data-speaking]")).toHaveCount(1);
  expect(repliesRead(sent)).toHaveLength(1);
});

test("a reply that was stopped is not read by itself, and the next whole one is", async ({ page, request }) => {
  await voicesOn(request, { auto: true });
  const sent = watchSpeak(page);
  await openStory(page, request);
  await setNarratorModel(request, "stand-in-slow");
  await composer(page).fill("Tell me everything.");
  await composer(page).press("Enter");
  const stop = page.getByRole("button", { name: "Stop", exact: true });
  await expect(stop).toBeVisible();
  await expect(replies(page).last().locator(".story-text")).toContainText("Stand-in");
  await stop.click();
  await expect(replies(page).last()).toContainText("Stopped early");
  await page.waitForTimeout(QUIET_MS);
  expect(sent).toHaveLength(0);
  await expect(lit(page)).toHaveCount(0);

  await setNarratorModel(request, "");
  await say(page, "Go on, then.");
  await expect(replies(page).last().locator(".beat[data-speaking]")).toHaveCount(1);
  expect(repliesRead(sent)).toHaveLength(1);

  // Stop, on the row being read, ends a reading that started by itself like any other.
  await press(lit(page), "Stop reading aloud");
  await expect(lit(page)).toHaveCount(0);
  const whenStopped = sent.length;
  await page.waitForTimeout(QUIET_MS);
  expect(sent.length).toBe(whenStopped);
});

test("the opening of a story begun on this screen is read by itself", async ({ page, request }) => {
  await ensureConnected(request);
  await voicesOn(request, { auto: true });
  const sent = watchSpeak(page);
  const world = await newStreet(request);
  await page.goto(`/#/world/${world.id}`);
  await page.getByRole("button", { name: "Start the first story" }).click();
  await page.getByRole("button", { name: "Begin" }).click();
  await finished(page);
  await expect(replies(page)).toHaveCount(1);
  await expect(replies(page).first().locator(".beat[data-speaking]")).toHaveCount(1);
  await expect(lit(page)).toHaveCount(0, { timeout: 15_000 });
  expect(repliesRead(sent)).toHaveLength(1);

  // Loaded again, the same opening is not read a second time: this visit did not ask for it.
  const whenOver = sent.length;
  await page.reload();
  await finished(page);
  await page.waitForTimeout(QUIET_MS);
  expect(sent.length).toBe(whenOver);
});

test("reading by itself keeps to its limit for one visit, says so once, and Listen still reads", async ({ page, request }) => {
  await voicesOn(request, { auto: true });
  // The smallest limit the screen offers is thousands of letters. To meet it within a few replies, the page
  // is told of a limit of a few hundred, in what the server answers about voices.
  await page.route("**/api/voices", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const res = await route.fetch();
    const view = (await res.json()) as VoicesView;
    await route.fulfill({ response: res, json: { ...view, job: { ...view.job, autoLimit: 300 } } });
  });
  const sent = watchSpeak(page);
  await openStory(page, request);

  // The first reply fits and is read whole.
  await say(page, "I hang my coat up.");
  await expect(replies(page).last().locator(".beat[data-speaking]")).toHaveCount(1);
  await expect(lit(page)).toHaveCount(0, { timeout: 15_000 });
  expect(repliesRead(sent)).toHaveLength(1);
  const afterFirst = sent.length;
  await expect(notice(page)).toHaveCount(0);

  // The second would go past the limit: none of it is read, and the page says why.
  await say(page, "I put the kettle on.");
  await expect(notice(page)).toContainText("Reading by itself has stopped for this visit");
  await expect(notice(page)).toContainText("The play button still reads any line.");
  expect(sent.length).toBe(afterFirst);
  await expect(lit(page)).toHaveCount(0);
  await notice(page).getByRole("button").click();
  await expect(notice(page)).toHaveCount(0);

  // The third is not read either, and nothing is said a second time.
  await say(page, "I sit down.");
  await page.waitForTimeout(QUIET_MS);
  expect(sent.length).toBe(afterFirst);
  await expect(notice(page)).toHaveCount(0);

  // The limit is for what is read without a press. A press reads as ever.
  await press(replies(page).last().locator(".beat").last(), "Listen from here");
  await expect(lit(page)).toHaveCount(1);
  await expect.poll(() => sent.length).toBeGreaterThan(afterFirst);
});

test.describe("reading on", () => {
  // A window too short for three replies, so that reading on has somewhere to go.
  test.use({ viewport: { width: 1100, height: 420 } });

  test("Listen ends with its reply until reading on is switched on, and then goes on through the replies after it", async ({ page, request }) => {
    await voicesOn(request);
    const sent = watchSpeak(page);
    await openStory(page, request);
    await say(page, "I hang my coat up.");
    await say(page, "I put the kettle on.");
    await expect(replies(page)).toHaveCount(3);

    // Off: from the last row of the first reply, that row is read and then it is over.
    await press(replies(page).first().locator(".beat").last(), "Listen from here");
    await expect(lit(page)).toHaveCount(1);
    await expect(lit(page)).toHaveCount(0);
    await page.waitForTimeout(QUIET_MS);
    expect(repliesRead(sent)).toHaveLength(1);
    const first = sent[0]!.message;

    // Switched on, in Settings.
    const story = page.url();
    await page.goto("/#/settings/voices");
    await section(page).getByRole("checkbox", { name: /Read on into the next reply/ }).check();
    await expect.poll(async () => (await json<VoicesView>(await request.get("/api/voices"))).job.readOn).toBe(true);
    await page.goto(story);
    await finished(page);
    sent.length = 0;

    // On: the same press reads that row, then the second reply, then the third, and ends at the story's newest words.
    await press(replies(page).first().locator(".beat").last(), "Listen from here");
    const stood = await page.locator(".story").evaluate((el) => el.scrollTop);
    await expect(replies(page).nth(1).locator(".beat[data-speaking]")).toHaveCount(1);
    await expect(replies(page).nth(2).locator(".beat[data-speaking]")).toHaveCount(1);
    // The page has not followed the reading down: it stands where the press left it.
    expect(await page.locator(".story").evaluate((el) => el.scrollTop)).toBe(stood);
    await expect(lit(page)).toHaveCount(0, { timeout: 15_000 });
    const read = repliesRead(sent);
    expect(read).toHaveLength(3);
    expect(read[0]).toBe(first);
    // Every paragraph of the second and third replies was asked for from its first, and nothing was asked for twice.
    for (const reply of read.slice(1)) expect(sent.filter((s) => s.message === reply)[0]!.block).toBeLessThanOrEqual(1);
    expect(new Set(sent.map((s) => `${s.message}:${s.block}:${s.part}`)).size).toBe(sent.length);
    // What the player typed is never asked for: only as many replies were read as the narrator wrote.
    expect(read.length).toBe(await replies(page).count());
  });

  test("Stop ends reading on at once, and a new reply being written ends it too", async ({ page, request }) => {
    await voicesOn(request, { readOn: true });
    const sent = watchSpeak(page);
    await openStory(page, request);
    await say(page, "I hang my coat up.");
    await say(page, "I put the kettle on.");

    await press(replies(page).first().locator(".beat").last(), "Listen from here");
    // Once it has gone on into the second reply, Stop.
    await expect(replies(page).nth(1).locator(".beat[data-speaking]")).toHaveCount(1);
    await press(lit(page), "Stop reading aloud");
    await expect(lit(page)).toHaveCount(0);
    const whenStopped = sent.length;
    await page.waitForTimeout(QUIET_MS);
    expect(sent.length).toBe(whenStopped);

    // Started again, and a line is sent while it reads.
    await press(replies(page).first().locator(".beat").first(), "Listen from here");
    await expect(lit(page)).toHaveCount(1);
    await composer(page).fill("I sit down.");
    await composer(page).press("Enter");
    await finished(page);
    await expect(lit(page)).toHaveCount(0);
    const whenSent = sent.length;
    await page.waitForTimeout(QUIET_MS);
    expect(sent.length).toBe(whenSent);
  });
});
