import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { MaterialView } from "../../src/shared/rules.ts";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { backToStory, ensureConnected, finished, json, newStreet, openElse, replies, say, sayFrom, drawnAs } from "./helpers.ts";

// The two heads. The test server starts with them asleep and with dice that
// always come up lowest, so a roll always strikes, the first piece is always
// drawn and the first idea is always picked. The stand-in note-taker scores
// every reply 2, the stand-in head says its piece "comes to a head now", and
// the stand-in narrator brings in what it is told word for word.
// What the heads are doing is on the page "The two heads". In the story itself
// the only sign of them is colour: red where Evil acted, blue where Chaos did.

const DEBT = "Walter owes the Ferrymen forty crowns and the note falls due this week.";
const IDEA = `(Stand-in head) About Walter Brask: ${DEBT.slice(0, -1)}. It comes to a head now.`;

const panel = (page: Page) => page.getByRole("region", { name: "The heads" });
const row = (page: Page, head: "evil" | "chaos") => panel(page).locator(`.head-row[data-head="${head}"]`);
const events = (page: Page) => panel(page).locator(".head-event");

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
  await tune(request, { on: false, evilAt: 24, chaosChance: 8, chaosCooldown: 2, rest: 5 });
});

test("the heads sleep until they are woken from their page", async ({ page, request }) => {
  await open(page, request);
  await openElse(page, "The two heads");
  await expect(panel(page)).toContainText("Both are asleep. The narrator works alone");
  // The switch moves once the server has taken the change.
  await panel(page).getByRole("checkbox").click();
  await expect(panel(page).getByRole("checkbox")).toBeChecked();
  await expect(panel(page)).toContainText("Tension 2.0");
  await expect(row(page, "evil")).toContainText("3 of 24 points");
  await expect(panel(page).getByLabel("Tension of reply 1")).toHaveValue("read");

  // What they are doing can be hidden, and stays hidden when the page is opened again.
  await panel(page).getByRole("button", { name: "Hide what the heads are doing" }).click();
  await expect(panel(page)).toContainText("What they are doing is hidden");
  await expect(row(page, "evil")).toHaveCount(0);
  await page.reload();
  await expect(panel(page)).toContainText("What they are doing is hidden");
  await panel(page).getByRole("button", { name: "Show what the heads are doing" }).click();
  await expect(row(page, "evil")).toBeVisible();
});

test("Evil is handed a Knife, its page shows its working, the narrator is told one thing, and the story shows it in red", async ({ page, request }) => {
  await tune(request, { on: true, evilAt: 6, chaosChance: 0, rest: 2 });
  let worldId = "";
  const { base } = await open(page, request, async (world) => {
    worldId = world.id;
    const walter = world.people.find((p) => p.name === "Walter Brask")!.id;
    await json<MaterialView>(await request.post(`/api/worlds/${world.id}/knives`, { data: { personId: walter, text: DEBT } }));
  });
  // Nothing in the story is coloured before a head has acted.
  await expect(page.locator("[data-head]")).toHaveCount(0);
  await openElse(page, "The two heads");
  await expect(row(page, "evil")).toContainText("3 of 6 points");
  await expect(row(page, "evil")).toContainText("Saving up. The last reply added 3.");
  await expect(row(page, "chaos")).toContainText("0 in 100 after each reply");

  await sayFrom(page, "The two heads", "I sit down.");
  await expect(events(page)).toHaveCount(1);
  const event = events(page).first();
  await expect(event).toContainText("Evil looked after reply 2");
  await expect(event).toContainText("Goes to the narrator with the next reply");
  await expect(event.locator(".head-pieces li")).toHaveText([`About Walter Brask: ${DEBT}`]);
  await expect(event.locator(".head-ideas li")).toContainText([IDEA]);
  await expect(event.locator(".head-ideas li")).toContainText(["Its kind: a debt or a favour is called in. Likely 3 of 5. Chosen by the dice"]);
  await expect(event).toContainText("The draw had 5 lots, 2 of them for nothing at all. Lot 1 came up.");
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

  // A score can be corrected, and Evil's points follow.
  await panel(page).getByLabel("Tension of reply 1").selectOption("8");
  await expect(panel(page).getByLabel("Tension of reply 1")).toHaveValue("8");
  await expect(panel(page)).toContainText("Tension 4.0");
  state = await json<PlayState>(await request.get(base));
  expect(state.heads.tension[0]).toMatchObject({ score: 8, byHand: true, read: 2 });

  // The world's page lists the Knife, and a chance card can be written there.
  await page.goto(`/#/world/${worldId}`);
  await page.getByRole("link", { name: "Knives and chance" }).click();
  await expect(page.locator('[data-material="knives"]')).toContainText(DEBT);
  await expect(page.locator('[data-material="knives"]')).toContainText("On Walter Brask");
  await page.getByRole("button", { name: "Add a card" }).click();
  const form = page.getByRole("dialog", { name: "A new chance card" });
  await form.getByLabel("Which way it falls").selectOption("good");
  await form.getByLabel("What can happen").fill("A travelling fair sets up on the common.");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.locator('[data-material="cards"]')).toContainText("A travelling fair sets up on the common.");
  await expect(page.locator('[data-material="cards"]')).toContainText("Good luck");
  await page.getByRole("button", { name: "Add a Knife" }).click();
  const knife = page.getByRole("dialog", { name: "A new Knife" });
  await knife.getByLabel("Who it is on").selectOption({ label: "Callum Reyes" });
  await knife.getByLabel("What is true").fill("Callum took forty pounds from the till at Hollin's and has not put it back.");
  await knife.getByRole("button", { name: "Save" }).click();
  await expect(page.locator('[data-material="knives"] [data-knife]')).toHaveCount(2);
});

test("a head's colour is full while its reply is the newest, and drained once the story has moved on", async ({ page, request }) => {
  // Older words pale only in "Only the words". The Doom Scroll keeps them as they were.
  await drawnAs(request, "words");
  await tune(request, { on: true, evilAt: 6, chaosChance: 0, rest: 2 });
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

test("Chaos rolls after a reply, the story shows it in blue, and the sliders change what it needs", async ({ page, request }) => {
  await tune(request, { on: true, evilAt: 60, chaosChance: 8, rest: 2 });
  await open(page, request, async (world) => {
    await json<MaterialView>(await request.post(`/api/worlds/${world.id}/cards`, { data: { luck: "good", text: "A travelling fair sets up on the common." } }));
  });
  // The test dice come up 1, so it struck after the opening, and the luck fell well.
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
  await expect(row(page, "chaos")).toContainText("Sitting out 2 more scenes, this one included.");

  // Too much: both stay quiet for twice as long.
  await event.getByRole("button", { name: "Too much" }).click();
  await expect(row(page, "evil")).toContainText("Leaving the story alone for 3 more replies.");

  await panel(page).getByText("Tune the heads").click();
  const slider = panel(page).getByRole("slider", { name: /Chaos's chance each reply/ });
  await slider.focus();
  await slider.press("ArrowRight");
  await expect(row(page, "chaos")).toContainText("9 in 100 after each reply");
});

test("Settings chooses which AI thinks for each head", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/heads");
  const evil = page.locator('[data-head-job="evil"]');
  await expect(evil.getByLabel("Which AI thinks for Evil")).toHaveValue("");
  await evil.getByLabel("Effort").selectOption("high");
  // The page shows it at once; it is loaded again only when it has been saved.
  const saved = page.waitForResponse((r) => r.request().method() === "PUT" && r.request().postData()?.includes('"enabled":false') === true && r.ok());
  await evil.getByRole("checkbox", { name: "Let Evil act" }).uncheck();
  await expect(evil.getByLabel("Effort")).toBeDisabled();
  await saved;
  await page.reload();
  await expect(page.locator('[data-head-job="evil"]').getByRole("checkbox", { name: "Let Evil act" })).not.toBeChecked();
  await expect(page.locator('[data-head-job="chaos"]').getByRole("checkbox", { name: "Let Chaos act" })).toBeChecked();
  // Put it back for the tests that follow.
  await page.locator('[data-head-job="evil"]').getByRole("checkbox", { name: "Let Evil act" }).check();
  await page.locator('[data-head-job="evil"]').getByLabel("Effort").selectOption("medium");
});

test("two quick changes to a head are saved in the order they were made, however slow the first one is", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/heads");
  const evil = page.locator('[data-head-job="evil"]');
  await page.route("**/api/heads/evil", async (route) => {
    if (route.request().postData()?.includes('"enabled":true')) await new Promise((done) => setTimeout(done, 600));
    await route.continue();
  });
  const before = page.waitForResponse((r) => r.request().postData()?.includes('"enabled":true') === true);
  const after = page.waitForResponse((r) => r.request().postData()?.includes('"enabled":false') === true);
  await evil.getByLabel("Effort").selectOption("high");
  await evil.getByRole("checkbox", { name: "Let Evil act" }).uncheck();
  await Promise.all([before, after]);
  const kept = (await (await request.get("/api/state")).json()) as { evil: { enabled: boolean; effort: string; connectionId: number | null; model: string } };
  expect(kept.evil).toMatchObject({ enabled: false, effort: "high" });
  // Put it back for the tests that follow.
  await request.put("/api/heads/evil", { data: { ...kept.evil, enabled: true, effort: "medium" } });
});
