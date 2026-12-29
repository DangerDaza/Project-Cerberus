import { expect, test, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { atRest, finished, json, openSheet, openStory, throwAway } from "./helpers.ts";

// A box that holds a number can be emptied and another number typed. These
// press real keys: filling a box in one go would not have shown that a box
// with 1 in it put the 1 straight back.

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

/** Takes out what a box holds a key at a time, as a phone's keyboard does, and says it is empty. */
async function empty(box: Locator): Promise<void> {
  await box.focus();
  await box.press("End");
  const held = (await box.inputValue()).length;
  for (let i = 0; i < held; i += 1) await box.press("Backspace");
  await expect(box).toHaveValue("");
}

async function fullWorld(page: Page, request: Parameters<typeof openStory>[1]): Promise<{ worldId: string; sam: number }> {
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  return { worldId, sam };
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the count of an opponent from the rule book can be emptied and another number typed", async ({ page, request }) => {
    const { worldId, sam } = await fullWorld(page, request);
    await json(
      await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
        data: { vitals: { hpMax: 12, ac: 14, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 1, die: 10 } } },
      }),
    );
    await page.reload();
    await finished(page);

    await page.getByRole("button", { name: "Fight", exact: true }).click();
    const opponents = page.getByRole("form", { name: "Fight" }).locator("[data-opponents]");
    await opponents.locator("summary").click();
    await field(opponents, "Look up a stat block").fill("Giant Rat");
    await opponents.getByRole("button", { name: /^Giant Rat page/ }).click();
    const count = opponents.getByLabel("How many of Giant Rat");
    await expect(count).toHaveValue("1");
    await expect(opponents.locator(".encounter-words")).toContainText("the opponents come to 25 XP");

    // The 1 goes, and the box stays empty. One is still what would be brought in.
    await count.tap();
    await empty(count);
    await expect(opponents.locator(".encounter-words")).toContainText("the opponents come to 25 XP");
    // Another number, a key at a time.
    await count.pressSequentially("3");
    await expect(count).toHaveValue("3");
    await expect(opponents.locator(".encounter-words")).toContainText("the opponents come to 75 XP");
    // Left empty, the box takes back the number it stood at.
    await empty(count);
    await field(opponents, "Look up a stat block").focus();
    await expect(count).toHaveValue("3");
    // Two figures, on the way through one.
    await empty(count);
    await count.pressSequentially("10");
    await expect(count).toHaveValue("10");
    await expect(opponents.locator(".encounter-words")).toContainText("the opponents come to 250 XP");
    // More than may be brought in at once comes down to the most.
    await empty(count);
    await count.pressSequentially("99");
    await expect(count).toHaveValue("12");

    await empty(count);
    await count.pressSequentially("2");
    await opponents.locator("[data-opponents-bring]").click();
    await expect(page.getByRole("form", { name: "Fight" }).getByLabel("Side of Giant Rat 2", { exact: true })).toHaveValue("against");
    const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
    expect(world.people.filter((p) => p.name.startsWith("Giant Rat"))).toHaveLength(2);
  });
});

test("a caster's level, spell slots and Pact Magic boxes on a sheet can be emptied and typed again", async ({ page, request }) => {
  const { worldId, sam } = await fullWorld(page, request);
  await json(
    await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
      data: { casting: { ability: "cha", level: 1, slots: [2, 0, 0, 0, 0, 0, 0, 0, 0], pact: { count: 1, level: 1 }, dc: null, attack: null, spells: [] } },
    }),
  );
  const sheet = await openSheet(page, worldId, "Sam Calloway");
  const casting = sheet.locator("[data-sheet-casting]");

  const level = field(casting, "Level as a caster");
  await expect(level).toHaveValue("1");
  await empty(level);
  await level.pressSequentially("5");
  await expect(level).toHaveValue("5");
  // Left empty, it takes back what it stood at.
  await empty(level);
  await level.blur();
  await expect(level).toHaveValue("5");
  await empty(level);
  await level.pressSequentially("11");
  await expect(level).toHaveValue("11");

  const first = casting.getByLabel("Level 1 spell slots");
  await expect(first).toHaveValue("2");
  await empty(first);
  await first.pressSequentially("4");
  await expect(first).toHaveValue("4");
  // A box that stands at 0 empties too, and takes a number with no 0 left in front of it.
  const third = casting.getByLabel("Level 3 spell slots");
  await expect(third).toHaveValue("0");
  await empty(third);
  await third.pressSequentially("3");
  await expect(third).toHaveValue("3");

  const pact = field(casting, "Pact Magic slots");
  const theirs = field(casting, "Their level");
  await expect(theirs).toHaveValue("1");
  await empty(theirs);
  await theirs.pressSequentially("5");
  await expect(theirs).toHaveValue("5");
  await empty(pact);
  await pact.pressSequentially("2");
  await expect(pact).toHaveValue("2");
  await expect(theirs).toHaveValue("5");

  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet).toBeHidden();
  const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(view.sheets[sam]!.casting).toMatchObject({ level: 11, slots: [4, 0, 3, 0, 0, 0, 0, 0, 0], pact: { count: 2, level: 5 } });
});

test("the XP an opponent is worth, and the Moves page's two number boxes, can be emptied and typed again", async ({ page, request }) => {
  const { worldId, sam } = await fullWorld(page, request);
  await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: { challenge: { rating: "2", xp: 450 } } }));
  const sheet = await openSheet(page, worldId, "Sam Calloway");
  const xp = field(sheet, "XP they are worth");
  await expect(xp).toHaveValue("450");
  await empty(xp);
  await xp.pressSequentially("600");
  await expect(xp).toHaveValue("600");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet).toBeHidden();
  const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(view.sheets[sam]!.challenge).toEqual({ rating: "2", xp: 600 });

  // A plot step's days.
  await page.goto(`/#/world/${worldId}/plots`);
  await page.getByRole("button", { name: "Add a plot" }).click();
  const plot = page.getByRole("dialog", { name: "A new plot" });
  const days = plot.getByRole("spinbutton", { name: /Days after the step before/ }).first();
  const stood = await days.inputValue();
  await empty(days);
  await days.pressSequentially("7");
  await expect(days).toHaveValue("7");
  await empty(days);
  await days.blur();
  await expect(days).toHaveValue("7");
  expect(stood).not.toBe("");
  await page.keyboard.press("Escape");
  await throwAway(page);
  await atRest(page);

  // How many messages the pretend player writes in each scene.
  await page.goto(`/#/world/${worldId}`);
  await page.locator('[data-moves="second"]').getByRole("button", { name: "Start one" }).click();
  const second = page.getByRole("dialog", { name: "A story the app plays" });
  const turns = second.getByRole("spinbutton", { name: /Messages the pretend player writes/ });
  await empty(turns);
  await turns.pressSequentially("2");
  await expect(turns).toHaveValue("2");
  await empty(turns);
  await turns.pressSequentially("99");
  await expect(turns).toHaveValue("12");
});
