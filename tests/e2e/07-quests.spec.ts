import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, QuestsView } from "../../src/shared/types.ts";
import { backToStory, composer, elseList, ensureConnected, finished, json, newStreet, openElse, say, yesTakeAway, yourPage } from "./helpers.ts";

// Quests: what is owed, promised and aimed for. The stand-in note-taker marks
// a sentence that says someone owes, promised or means to do something, and
// reads "It is done: X." as the story showing the open one that says X
// finished, and "It has fallen through: X." as it having failed.
// The story's screen says nothing about quests until one may be finished. How
// many are open is said beside "Your character" in the list of everything else.

const DEBT = "Callum owes Walter forty pounds for the gate.";
const PROMISE = "Walter promised to lend Sam his long ladder.";
const GOAL = "Callum means to buy a moped by the summer.";
const PAID = "It is done: Callum owes Walter forty pounds.";
const PAID_AGAIN = "It is done: Callum owes Walter forty pounds for the gate.";

const popup = (page: Page) => page.getByRole("region", { name: "A quest may be finished" });

/** From the story: what the list of everything else says beside "Your character", whose page holds the quests; then back to the story. */
async function expectOpen(page: Page, note: string): Promise<void> {
  await composer(page).focus();
  await page.keyboard.press("Tab");
  const yours = elseList(page).getByRole("link", { name: /^Your character/ });
  await expect(yours).toHaveAccessibleName(note === "" ? "Your character" : new RegExp(`^Your character\\s*${note}$`));
  await backToStory(page);
}
const column = (page: Page, kind: "debt" | "promise" | "goal" | "closed") => page.locator(`[data-quests="${kind}"]`);

async function open(page: Page, request: APIRequestContext): Promise<{ worldId: string; storyId: number; base: string }> {
  await ensureConnected(request);
  const world = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "A quiet night",
        playerId: id("Sam Calloway"),
        scene: { place: "The end of the row", storyTime: "2026-03-03T19:40", weather: "Rain" },
        castIds: [id("Walter Brask"), id("Callum Reyes")],
        opening: "Sam gets home from a late shift.",
      },
    }),
  );
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  return { worldId: world.id, storyId, base: `/api/worlds/${world.id}/stories/${storyId}` };
}

test("a paid debt is asked about over the line you write on, and closes only on a yes", async ({ page, request }) => {
  const { base } = await open(page, request);
  await expectOpen(page, "");

  await say(page, `${DEBT} ${PROMISE} ${GOAL} The streetlight is out.`);
  await expectOpen(page, "3 quests open");
  await expect(popup(page)).toHaveCount(0);

  // The story shows the debt paid. Nothing closes: the question is put, with the line.
  await say(page, `Callum counted forty pounds into Walter's hand. ${PAID}`);
  await expect(popup(page)).toBeVisible();
  await expect(popup(page)).toContainText("Debt");
  await expect(popup(page)).toContainText("The story shows this done. Mark it done?");
  await expect(popup(page)).toContainText(DEBT);
  await expect(popup(page).locator("blockquote")).toHaveText(PAID);
  await expectOpen(page, "3 quests open, one is waiting for your answer");
  const waiting = await json<QuestsView>(await request.get(`${base}/quests`));
  expect(waiting.quests.find((q) => q.text === DEBT)).toMatchObject({ state: "open", closed: null, offer: { how: "done", quote: PAID } });

  // Not yet: it stays open, and the question goes away.
  await popup(page).getByRole("button", { name: "Not yet" }).click();
  await expect(popup(page)).toHaveCount(0);
  await expectOpen(page, "3 quests open");

  // The line that was turned down does not ask again.
  await say(page, `Walter puts the kettle on. ${PAID}`);
  await expect(popup(page)).toHaveCount(0);
  await expectOpen(page, "3 quests open");

  // The story shows it with a new line, and this time the answer is yes.
  await say(page, `Walter folds the notes into his wallet. ${PAID_AGAIN}`);
  await popup(page).getByRole("button", { name: "Mark done" }).click();
  await expect(popup(page)).toHaveCount(0);
  await expectOpen(page, "2 quests open");
  const after = await json<QuestsView>(await request.get(`${base}/quests`));
  expect(after.quests.find((q) => q.text === DEBT)).toMatchObject({ state: "done", offer: null, closed: { by: "story", quote: PAID_AGAIN } });

  // Undo takes the reply back, and with it the question and the yes.
  await page.getByRole("button", { name: "Undo" }).click();
  await expectOpen(page, "3 quests open");
  const undone = await json<PlayState>(await request.get(base));
  expect(undone.quests).toMatchObject({ open: 3, asking: [] });
});

test("a debt that someone only says is paid is asked about with whose word it is", async ({ page, request }) => {
  const { base } = await open(page, request);
  await say(page, DEBT);
  await expectOpen(page, "1 quest open");

  // Nothing is shown. Callum only says so, and the question says that.
  await say(page, "Callum says it is done: Callum owes Walter forty pounds.");
  await expect(popup(page)).toBeVisible();
  await expect(popup(page)).toContainText("Callum Reyes says this is done. The story has not shown it. Mark it done?");
  await expect(popup(page)).not.toContainText("The story shows this done");
  const waiting = await json<QuestsView>(await request.get(`${base}/quests`));
  expect(waiting.quests.find((q) => q.text === DEBT)).toMatchObject({ state: "open", offer: { how: "done", saidBy: "Callum Reyes" } });

  // It is the player's call. Not yet leaves the debt standing.
  await popup(page).getByRole("button", { name: "Not yet" }).click();
  await expect(popup(page)).toHaveCount(0);
  await expectOpen(page, "1 quest open");
});

test("a moved van asks nothing, and a promise that falls through says so", async ({ page, request }) => {
  const { base } = await open(page, request);
  await say(page, "Sam's van is parked on Mill Lane. Walter promised to mend the fence by Friday.");
  await expectOpen(page, "1 quest open");

  // An ordinary changed fact is closed quietly.
  await say(page, "It is no longer true that Sam's van is parked on Mill Lane.");
  // The notes are taken after the reply, so they are waited for before looking at what they asked.
  await expect.poll(async () => (await json<PlayState>(await request.get(base))).notes.ended.map((f) => f.text)).toEqual(["Sam's van is parked on Mill Lane."]);
  expect((await json<PlayState>(await request.get(base))).quests.asking).toEqual([]);
  await expect(popup(page)).toHaveCount(0);

  // A promise that will not be kept is asked about in its own words.
  await say(page, "It has fallen through: mend the fence.");
  await expect(popup(page)).toContainText("Promise");
  await expect(popup(page)).toContainText("The story shows this broken. Close it as broken?");
  await popup(page).getByRole("button", { name: "Mark broken" }).click();
  await expect(popup(page)).toHaveCount(0);
  await expectOpen(page, "");
});

test("the page Quests lists what is owed, promised and aimed for, and lets you fix it by hand", async ({ page, request }) => {
  const { base } = await open(page, request);
  await say(page, `${DEBT} ${PROMISE} ${GOAL}`);
  await say(page, `Callum counted forty pounds into Walter's hand. ${PAID}`);
  await expect(popup(page)).toBeVisible();

  // They are on the page of the character you play, under Quests.
  await openElse(page, "Quests");
  await expect(yourPage(page).locator("[data-quests-of]")).toBeVisible();
  await expect(column(page, "debt").locator(".quest")).toHaveCount(1);
  await expect(column(page, "debt")).toContainText(DEBT);
  await expect(column(page, "debt")).toContainText("From scene 1");
  await expect(column(page, "promise")).toContainText(PROMISE);
  await expect(column(page, "goal")).toContainText(GOAL);

  // The waiting question is shown on the quest it is about, and can be answered here.
  const debt = column(page, "debt").locator(".quest");
  await expect(debt.locator("[data-ask]")).toContainText("The story shows this done. Mark it done?");
  await expect(debt.locator("[data-ask] blockquote")).toHaveText(PAID);
  await debt.getByRole("button", { name: "Mark done" }).click();
  await expect(column(page, "debt")).toContainText("Nothing is owed.");
  await column(page, "closed").locator("summary").click();
  const closed = column(page, "closed").locator(".quest");
  await expect(closed).toContainText(DEBT);
  await expect(closed).toContainText("Done");
  await expect(closed).toContainText("Closed on your yes");
  await expect(closed.locator("blockquote")).toHaveText(PAID);

  // Opened again: it is owed once more.
  await closed.getByRole("button", { name: "Open it again" }).click();
  await expect(column(page, "debt")).toContainText(DEBT);
  await expect(column(page, "closed")).toHaveCount(0);

  // Written by hand.
  await page.getByRole("button", { name: "Add one by hand" }).click();
  const dialog = page.getByRole("dialog", { name: "A new quest" });
  await dialog.getByLabel("What it is").selectOption("goal");
  await dialog.getByLabel("In one sentence").fill("Sam means to repaint the van before the fair.");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  const mine = column(page, "goal").locator(".quest", { hasText: "repaint the van" });
  await expect(mine).toContainText("Written by you");

  // Its words and its kind can be changed.
  await mine.getByRole("button", { name: "Change" }).click();
  const change = page.getByRole("dialog", { name: "Change a quest" });
  await change.getByLabel("What it is").selectOption("promise");
  await change.getByLabel("In one sentence").fill("Sam promised Walter to repaint the van before the fair.");
  await change.getByRole("button", { name: "Save", exact: true }).click();
  await expect(column(page, "promise")).toContainText("Sam promised Walter to repaint the van before the fair.");
  await expect(column(page, "goal")).not.toContainText("repaint the van");

  // Closed by hand as given up, with a line saying how.
  const goal = column(page, "goal").locator(".quest", { hasText: GOAL });
  await goal.getByRole("button", { name: "Close it" }).click();
  const close = page.getByRole("dialog", { name: "Close a quest" });
  await close.getByRole("radio", { name: "Given up" }).check();
  await close.getByLabel("How it ended, in a line").fill("He spent the money on the gate.");
  await close.getByRole("button", { name: "Close it" }).click();
  await expect(close).toBeHidden();
  await column(page, "closed").locator("summary").click();
  const givenUp = column(page, "closed").locator(".quest", { hasText: GOAL });
  await expect(givenUp).toContainText("Given up");
  await expect(givenUp).toContainText("Closed by you");

  // Taken off the list: it stops being a quest, and its note stays in memory.
  await column(page, "promise").locator(".quest", { hasText: PROMISE }).getByRole("button", { name: "Change" }).click();
  await page.getByRole("dialog", { name: "Change a quest" }).getByRole("button", { name: "Take it off the list" }).click();
  await yesTakeAway(page);
  await expect(column(page, "promise")).not.toContainText(PROMISE);
  const view = await json<QuestsView>(await request.get(`${base}/quests`));
  expect(view.quests.map((q) => q.text)).not.toContain(PROMISE);
  const state = await json<PlayState>(await request.get(base));
  expect(state.quests.open).toBe(2);

  // And the narrator is still told the promise, as an ordinary note.
  await page.goto(`/#/world/${view.world.id}/memory`);
  await expect(page.locator(".fact", { hasText: PROMISE })).toHaveCount(1);
});
