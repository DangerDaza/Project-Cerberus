import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { MaterialView } from "../../src/shared/rules.ts";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { chapter, openPerson, stateNow, backToStory, ensureConnected, finished, job, json, newStreet, openElse, part, replies, say, sayFrom, settingSwitch, drawnAs } from "./helpers.ts";

// The two heads. The test server starts with them asleep and with dice that
// always come up lowest, so a roll always strikes, the first piece is always
// drawn and the first idea is always picked. The stand-in note-taker scores
// every reply 2, the stand-in head says its piece "comes to a head now", and
// the stand-in narrator brings in what it is told word for word.
// What the heads are doing is in Settings, on the page "Evil and Chaos". In the story itself
// the only sign of them is colour: red where Evil acted, blue where Chaos did.

const DEBT = "Walter owes the Ferrymen forty crowns and the note falls due this week.";
const IDEA = `(Stand-in head) About Walter Brask: ${DEBT.slice(0, -1)}. It comes to a head now.`;

const PICTURES = process.env.CERBERUS_PICTURES;

const panel = (page: Page) => page.locator("#settings-heads");
const row = (page: Page, head: "evil" | "chaos") => panel(page).locator(`.head-row[data-head="${head}"]`);
const events = (page: Page) => panel(page).locator(".head-event");
/**
 * Both heads awake, or both asleep, in the world Settings shows. The tests start with both asleep under the
 * old switch for both, which Settings no longer has: its address is still there for this.
 */
async function bothAwake(request: APIRequestContext, on: boolean): Promise<void> {
  const { settingsOf } = await stateNow(request);
  await json(await request.put(`/api/heads?of=${settingsOf ?? ""}`, { data: { on } }));
}

async function tune(request: APIRequestContext, change: object): Promise<void> {
  await json(await request.put("/api/heads", { data: change }));
}

async function open(page: Page, request: APIRequestContext, before?: (world: WorldDetail) => Promise<void>): Promise<{ worldId: string; storyId: number; base: string }> {
  await ensureConnected(request);
  const world = await newStreet(request);
  await before?.(world);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "A quiet night",
        playerId: id("Sam Calloway"),
        scene: { place: "The end of the row", storyTime: "2026-03-03T19:40", weather: "Rain" },
        castIds: [id("Walter Brask")],
        opening: "Sam gets home from a late shift.",
      },
    }),
  );
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  return { worldId: world.id, storyId, base: `/api/worlds/${world.id}/stories/${storyId}` };
}

test.afterEach(({ request }) => drawnAs(request, "rows"));

test.afterEach(async ({ request }) => {
  // Back to sleep, so the tests after this one play the plain narrator.
  await tune(request, { on: false, evilFrom: 8, evilWait: 4, evilRest: 12, evilDice: 0, chaosFrom: 3, chaosWait: 3, chaosRest: 6 });
});

test("the heads sleep until they are woken from their page, each by its own switch", async ({ page, request }) => {
  await open(page, request);
  await openElse(page, "The two heads");
  await expect(panel(page)).toContainText("Both are asleep. The narrator works alone");
  // There is no switch for both any more. Each head has its own, and both show off while both sleep.
  await expect(page.locator(".settings-page").getByText("Both awake")).toHaveCount(0);
  await expect(settingSwitch(page, "Evil")).not.toBeChecked();
  await expect(settingSwitch(page, "Chaos")).not.toBeChecked();
  // Waking one wakes only that one. The switch moves once the server has taken the change.
  await settingSwitch(page, "Evil").click();
  await expect(settingSwitch(page, "Evil")).toBeChecked();
  await expect(settingSwitch(page, "Chaos")).not.toBeChecked();
  await expect(panel(page)).not.toContainText("Both are asleep");
  await settingSwitch(page, "Chaos").click();
  await expect(settingSwitch(page, "Chaos")).toBeChecked();
  await expect(settingSwitch(page, "Evil")).toBeChecked();
  await expect(panel(page)).toContainText("Tension 2 of 10");
  await expect(panel(page)).toContainText("Going well 5 of 10 for your character");
  await expect(row(page, "evil")).toContainText("Starts counting once things go 8 or better.");
  await expect(panel(page).getByLabel("Tension of reply 1")).toHaveValue("read");

  // What they are doing can be hidden, and stays hidden when the page is opened again.
  await panel(page).getByRole("button", { name: "Hide what the heads are doing" }).click();
  await expect(panel(page)).toContainText("What they are doing is hidden");
  await expect(row(page, "evil")).toHaveCount(0);
  await page.reload();
  // Opened afresh, not from a story, what they are doing is folded away until it is asked for.
  await panel(page).getByText("What they are doing lately").click();
  await expect(panel(page)).toContainText("What they are doing is hidden");
  await panel(page).getByRole("button", { name: "Show what the heads are doing" }).click();
  await expect(row(page, "evil")).toBeVisible();
});

test("Evil is handed a Knife, its page shows its working, the narrator is told one thing, and the story shows it in red", async ({ page, request }) => {
  await tune(request, { on: true, evilFrom: 1, evilWait: 1, evilRest: 2, evilDice: 0, chaosFrom: 1, chaosWait: 20, chaosRest: 6 });
  let worldId = "";
  const { base } = await open(page, request, async (world) => {
    worldId = world.id;
    const walter = world.people.find((p) => p.name === "Walter Brask")!.id;
    await json<MaterialView>(await request.post(`/api/worlds/${world.id}/knives`, { data: { personId: walter, text: DEBT } }));
  });
  // Nothing in the story is coloured before a head has acted.
  await expect(page.locator("[data-head]")).toHaveCount(0);
  await openElse(page, "The two heads");
  await expect(row(page, "evil")).toContainText("0 of 1 reply counted");
  await expect(row(page, "evil")).toContainText("Counting: it acts after 1 more reply where things go 1 or better.");
  await expect(row(page, "chaos")).toContainText("Starts counting once tension is 1 or less.");

  await sayFrom(page, "The two heads", "I sit down.");
  await expect(events(page)).toHaveCount(1);
  const event = events(page).first();
  await expect(event).toContainText("Evil looked after reply 2");
  await expect(event).toContainText("Goes to the narrator with the next reply");
  await expect(event.locator(".head-pieces li")).toHaveText([`About Walter Brask: ${DEBT}`]);
  await expect(event.locator(".head-ideas li")).toContainText([IDEA]);
  await expect(event.locator(".head-ideas li")).toContainText(["Its kind: a debt or a favour is called in. Likely 3 of 5. Chosen by the dice"]);
  await expect(event).toContainText("The draw had 3 lots. Lot 1 came up.");
  await expect(event).toContainText("What the narrator will be told");
  await expect(event.locator(".head-note")).toContainText(`This happens in this reply: ${IDEA}`);
  await expect(row(page, "evil")).toContainText("What was chosen has not been shown yet.");

  // The next reply brings it in, and its reader finds it there. Those words, and no others, are in Evil's colour.
  await backToStory(page);
  await say(page, "I wait.");
  await expect(replies(page).last()).toContainText(IDEA);
  await expect(replies(page).last().locator(".by-evil")).toContainText(DEBT);
  await expect(page.locator(".by-chaos")).toHaveCount(0);
  await expect(replies(page).first().locator("[data-head]")).toHaveCount(0);
  await openElse(page, "The two heads");
  await expect(event).toContainText("Shown in the story");
  await expect(event).toContainText("The story showed it:");
  await expect(row(page, "evil")).toContainText("Leaving the story alone for 1 more reply.");

  // Stale puts the Knife away. Taking it back brings the Knife back.
  await event.getByRole("button", { name: "Stale" }).click();
  await expect(event.getByRole("button", { name: "Stale" })).toHaveAttribute("aria-pressed", "true");
  await expect(panel(page)).toContainText("running low on things to work from");
  let state = await json<PlayState>(await request.get(base));
  expect(state.heads.material.evil).toEqual({ fresh: 0, used: 0, away: 1 });
  await event.getByRole("button", { name: "Stale" }).click();
  await expect(event.getByRole("button", { name: "Stale" })).toHaveAttribute("aria-pressed", "false");
  state = await json<PlayState>(await request.get(base));
  expect(state.heads.material.evil).toEqual({ fresh: 0, used: 1, away: 0 });
  expect(state.heads.events[0]).toMatchObject({ state: "shown", verdict: "" });

  // A score can be corrected, and what the head goes by follows.
  await panel(page).getByLabel("Tension of reply 3").selectOption("8");
  await expect(panel(page).getByLabel("Tension of reply 3")).toHaveValue("8");
  await expect(panel(page)).toContainText("Tension 8 of 10");
  await panel(page).getByLabel("Going well of reply 3").selectOption("9");
  await expect(panel(page)).toContainText("Going well 9 of 10");
  state = await json<PlayState>(await request.get(base));
  expect(state.heads.tension[2]).toMatchObject({ score: 8, byHand: true, read: 2 });
  expect(state.heads.going[2]).toMatchObject({ score: 9, byHand: true, read: 5 });

  // The Knife is on the page of whoever it is on, and a chance card is written under Random events.
  const walter = await openPerson(page, worldId, "Walter Brask", "Secrets");
  await expect(walter.locator("[data-knives-of]")).toContainText(DEBT);
  await page.goto(`/#/world/${worldId}/chance`);
  await expect(page.locator('[data-material="cards"]')).toBeVisible();
  await expect(page.locator('[data-material="knives"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Add a card" }).click();
  const form = page.getByRole("dialog", { name: "A new chance card" });
  await form.getByLabel("Which way it falls").selectOption("good");
  await form.getByLabel("What can happen").fill("A travelling fair sets up on the common.");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.locator('[data-material="cards"]')).toContainText("A travelling fair sets up on the common.");
  await expect(page.locator('[data-material="cards"]')).toContainText("Good luck");
  const callum = await openPerson(page, worldId, "Callum Reyes", "Secrets");
  await callum.locator("[data-knives-of]").getByRole("button", { name: "Add a Knife" }).click();
  const knife = page.getByRole("dialog", { name: "A new Knife" });
  await expect(knife.getByLabel("Who it is on")).toBeDisabled();
  await knife.getByLabel("What is true").fill("Callum took forty pounds from the till at Hollin's and has not put it back.");
  await knife.getByRole("button", { name: "Save" }).click();
  await expect(callum.locator("[data-knives-of] [data-knife]")).toHaveCount(1);
});

test("a head's colour is full while its reply is the newest, and drained once the story has moved on", async ({ page, request }) => {
  // Older words pale only in "Only the words". The Doom Scroll keeps them as they were.
  await drawnAs(request, "words");
  await tune(request, { on: true, evilFrom: 1, evilWait: 1, evilRest: 2, evilDice: 0, chaosFrom: 1, chaosWait: 20, chaosRest: 6 });
  await open(page, request, async (world) => {
    const walter = world.people.find((p) => p.name === "Walter Brask")!.id;
    await json<MaterialView>(await request.post(`/api/worlds/${world.id}/knives`, { data: { personId: walter, text: DEBT } }));
  });
  await say(page, "I sit down.");
  await say(page, "I wait.");
  // The third reply is the one Evil reached into.
  const mark = replies(page).nth(2).locator(".by-evil");
  await expect(mark).toContainText(DEBT);
  await expect(mark).toHaveCSS("color", "rgb(255, 74, 54)");
  // The words around it stay grey: colour marks what the head did, not the whole reply.
  await expect(replies(page).nth(2)).not.toHaveCSS("color", "rgb(255, 74, 54)");

  await say(page, "I get up.");
  await expect(replies(page)).toHaveCount(4);
  await expect(mark).toContainText(DEBT);
  await expect(mark).not.toHaveCSS("color", "rgb(255, 74, 54)");

  // It is part of the story's record, so it is still there when the page is opened again.
  await page.reload();
  await finished(page);
  await expect(replies(page).nth(2).locator(".by-evil")).toContainText(DEBT);
  await expect(page.locator("[data-head]")).toHaveCount(1);
});

test("Chaos acts once the story is calm, the story shows it in blue, and the sliders change when", async ({ page, request }) => {
  await tune(request, { on: true, evilFrom: 10, evilWait: 20, evilDice: 0, chaosFrom: 3, chaosWait: 0, chaosRest: 2 });
  await open(page, request, async (world) => {
    await json<MaterialView>(await request.post(`/api/worlds/${world.id}/cards`, { data: { luck: "good", text: "A travelling fair sets up on the common." } }));
  });
  // It waits for no reply here, so it acted after the opening, and the luck fell well.
  await openElse(page, "The two heads");
  const event = events(page).first();
  await expect(event).toContainText("Chaos looked after reply 1");
  await expect(event).toContainText("The luck fell well this time.");
  await expect(event.locator(".head-pieces li")).toHaveText(["Chance card: A travelling fair sets up on the common."]);
  await expect(row(page, "chaos")).toContainText("What was chosen has not been shown yet.");
  await backToStory(page);
  await say(page, "I look out of the window.");
  await expect(replies(page).last()).toContainText("A travelling fair sets up on the common. It comes to a head now.");
  await expect(replies(page).last().locator(".by-chaos")).toContainText("A travelling fair sets up on the common.");
  await expect(page.locator(".by-evil")).toHaveCount(0);
  await openElse(page, "The two heads");
  await expect(row(page, "chaos")).toContainText("Leaving the story alone for 1 more reply.");

  // Too much: it stays quiet for twice as long.
  await event.getByRole("button", { name: "Too much" }).click();
  await expect(row(page, "chaos")).toContainText("Leaving the story alone for 3 more replies.");

  await panel(page).locator("summary", { hasText: "Fine-tune" }).click();
  const slider = panel(page).getByRole("slider", { name: /Counts while tension is at most/ });
  await slider.focus();
  await slider.press("ArrowRight");
  await expect.poll(async () => (await stateNow(request)).heads.chaosFrom).toBe(4);
  if (PICTURES) {
    await event.getByRole("button", { name: "Too much" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${PICTURES}/heads-tune.png`, fullPage: true });
  }
});

test("what a person does once their secret is out is written with it, and the next reply shows it done", async ({ page, request }) => {
  await tune(request, { on: true, evilFrom: 10, evilWait: 20, evilRest: 2, evilDice: 0, chaosFrom: 1, chaosWait: 20, chaosRest: 2 });
  const { worldId, base } = await open(page, request);
  const walter = (await json<{ people: { id: number; name: string }[] }>(await request.get(`/api/worlds/${worldId}`))).people.find((p) => p.name === "Walter Brask")!;
  await openElse(page, "Who is here");
  await page.getByRole("button", { name: "Give Walter Brask something to hide" }).click();
  const form = page.getByRole("dialog", { name: "What Walter Brask hides" });
  await form.getByLabel("What it is about").fill("the fire at the mill");
  await form.getByLabel("What is really so").fill("He set the mill alight.");
  await form.getByLabel("What they say instead").fill("A lamp was knocked over.");
  await form.getByLabel(/^What they do/).fill("He tries to burn the ferry house down.");
  await form.getByRole("button", { name: "Save" }).click();
  // Refused in plain words, with everything typed still there.
  await expect(page.getByText(/Write it as done/).first()).toBeVisible();
  await expect(form.getByLabel("What it is about")).toHaveValue("the fire at the mill");
  await form.getByLabel(/^What they do/).fill("He burns the ferry house down.");
  if (PICTURES) {
    await form.getByLabel(/^What they do/).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${PICTURES}/secret-desktop.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await form.getByLabel(/^What they do/).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${PICTURES}/secret-phone.png` });
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  const cover = (await json<{ covers: { id: number; personId: number }[] }>(await request.get(`/api/worlds/${worldId}/covers`))).covers.find((c) => c.personId === walter.id)!;
  await json(await request.post(`${base}/covers/${cover.id}/out`, { data: { reason: "" } }));
  await expect.poll(async () => (await json<PlayState>(await request.get(base))).heads.events[0]?.state).toBe("waiting");
  await backToStory(page);
  await say(page, "I run after him.");
  await expect(replies(page).last().locator(".by-evil")).toContainText("He burns the ferry house down.");
  await openElse(page, "The two heads");
  await expect(events(page).first()).toContainText("A secret came out after reply 1");
  await expect(events(page).first()).toContainText("This is what happens");
  if (PICTURES) {
    await expect(page.locator(".wipe")).toHaveCount(0);
    await page.screenshot({ path: `${PICTURES}/secret-out.png`, fullPage: true });
  }
});

test("Settings chooses which AI thinks for each head", async ({ page, request }) => {
  await ensureConnected(request);
  await bothAwake(request, true);
  // Which AI, in the table of who does what; whether it acts at all, on the heads' own page.
  await page.goto("/#/settings/jobs");
  const evil = job(page, "Evil");
  await expect(evil.ai).toHaveValue("");
  await expect(evil.ai.locator("option").first()).toHaveText("The narrator's");
  await evil.effort.selectOption("high");
  await page.goto("/#/settings/heads");
  // The page shows it at once; it is loaded again only when it has been saved.
  const saved = page.waitForResponse((r) => r.request().method() === "PUT" && r.request().postData()?.includes('"enabled":false') === true && r.ok());
  await settingSwitch(page, "Evil").uncheck();
  await saved;
  await page.reload();
  await expect(settingSwitch(page, "Evil")).not.toBeChecked();
  await expect(settingSwitch(page, "Chaos")).toBeChecked();
  expect((await stateNow(request)).evil).toMatchObject({ enabled: false, effort: "high" });
  // The table says it is off, and where that is switched.
  await page.goto("/#/settings/jobs");
  await expect(page.locator('[data-job="evil"]')).toContainText("Switched off");
  // Put it back for the tests that follow.
  await evil.effort.selectOption("medium");
  await page.goto("/#/settings/heads");
  await settingSwitch(page, "Evil").check();
  await expect.poll(async () => (await stateNow(request)).evil).toMatchObject({ enabled: true, effort: "medium" });
  await bothAwake(request, false);
});

test("two quick changes to a head are saved in the order they were made, however slow the first one is", async ({ page, request }) => {
  await ensureConnected(request);
  await bothAwake(request, true);
  await page.goto("/#/settings/jobs");
  await page.route("**/api/heads/evil", async (route) => {
    if (route.request().postData()?.includes('"enabled":true')) await new Promise((done) => setTimeout(done, 600));
    await route.continue();
  });
  const before = page.waitForResponse((r) => r.request().postData()?.includes('"enabled":true') === true);
  const after = page.waitForResponse((r) => r.request().postData()?.includes('"enabled":false') === true);
  // The effort is in the table under AI, the switch on the heads' own page: the two are one saved thing.
  await job(page, "Evil").effort.selectOption("high");
  await (await part(page, "Evil and Chaos")).click();
  await settingSwitch(page, "Evil").uncheck();
  await Promise.all([before, after]);
  const kept = await stateNow(request);
  expect(kept.evil).toMatchObject({ enabled: false, effort: "high" });
  // Put it back for the tests that follow.
  await request.put(`/api/heads/evil?of=${kept.settingsOf}`, { data: { ...kept.evil, enabled: true, effort: "medium" } });
  await bothAwake(request, false);
});
