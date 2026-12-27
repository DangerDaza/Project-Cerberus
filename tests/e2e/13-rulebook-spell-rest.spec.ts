import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { byHand, json, openSheet, openStory } from "./helpers.ts";

// The spells someone chose for their class change only when the rule book lets them: after a Long Rest for a Cleric,
// a Druid, a Wizard, a Paladin and a Ranger, with a new level for a Bard, a Sorcerer and a Warlock. The sheet says
// which it is, holds what is saved, and the server refuses what the book does not allow.

const SCORES = { str: 10, dex: 12, con: 14, int: 14, wis: 16, cha: 10 };
const vitals = { hpMax: 10, ac: 13, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 1, die: 8 } };
const CANTRIPS = ["Guidance", "Light", "Sacred Flame"];
const FOUR = ["Bless", "Cure Wounds", "Guiding Bolt", "Healing Word"];

const cleric = (names: string[], more: Record<string, unknown> = {}) => ({
  scores: SCORES,
  proficiency: 2,
  vitals,
  casting: { ability: "wis", level: 1, slots: [2], spells: names.map((name) => ({ name })) },
  character: {
    cls: "class:cleric",
    level: 1,
    background: "background:acolyte",
    species: "species:human",
    choices: { method: "own", scores: SCORES, cantrips: CANTRIPS, spells: FOUR, picks: { "divine-order": ["protector"] } },
  },
  ...more,
});

async function begin(page: Page, request: APIRequestContext, sheet: Record<string, unknown>): Promise<{ worldId: string; storyId: number; sam: number }> {
  const { worldId, storyId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: sheet }));
  return { worldId, storyId, sam };
}
const savedOf = async (request: APIRequestContext, worldId: string, sam: number) => (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
const longRest = async (request: APIRequestContext, worldId: string, storyId: number, sam: number) =>
  json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/book/rest`, { data: { kind: "long", people: [{ personId: sam }] } }));
const chooserOf = (page: Page): Locator => page.getByRole("dialog", { name: "Choose spells" });
const takeOff = (scope: Locator, name: string): Locator => scope.getByRole("button", { name: `Take ${name} off the sheet` });

test("a Cleric's prepared spells stay as saved until a Long Rest ends, on the sheet, in the list and on the server", async ({ page, request }) => {
  const { worldId, storyId, sam } = await begin(page, request, cleric([...CANTRIPS, ...FOUR]));

  // The sheet says when they change, and holds what is saved.
  const sheet = await openSheet(page, worldId, "Sam Calloway");
  const casting = sheet.locator("[data-sheet-casting]");
  await expect(casting.locator("[data-spell-hold]")).toHaveText(
    "The spells they have prepared stay as saved until they finish a Long Rest. Their cantrips stay as saved until they gain a level, which lets one be replaced. One not saved yet can still be taken off.",
  );
  for (const name of ["Bless", "Healing Word", "Light"]) await expect(takeOff(casting, name)).toBeDisabled();
  // The list of spells holds them too. One added now is not saved yet, and comes off again.
  await casting.locator("[data-spell-choose]").click();
  const chooser = chooserOf(page);
  await chooser.getByLabel("Find by name").fill("b");
  await expect(takeOff(chooser, "Bless")).toBeDisabled();
  await chooser.getByRole("button", { name: "Add Bane" }).click();
  await expect(takeOff(chooser, "Bane")).toBeEnabled();
  await takeOff(chooser, "Bane").click();
  await chooser.getByRole("button", { name: "Done" }).click();
  await sheet.getByRole("button", { name: "Cancel" }).click();

  // Whatever a page sends, the server refuses the change, and says why.
  const swapped = [...CANTRIPS, "Bane", "Cure Wounds", "Guiding Bolt", "Healing Word"];
  const refused = await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: cleric(swapped) });
  expect(refused.status()).toBe(409);
  expect(((await refused.json()) as { error: string }).error).toBe(
    "A Cleric changes the spells they have prepared when they finish a Long Rest, and they have finished none since the list was last changed. Bless stays prepared until then.",
  );
  // A fifth prepared spell is one more than a level 1 Cleric has, with the one an Acolyte's Magic Initiate adds by hand: a sixth is refused.
  expect((await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: cleric([...CANTRIPS, ...FOUR, "Bane"]) })).status()).toBe(200);
  const sixth = await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: cleric([...CANTRIPS, ...FOUR, "Bane", "Command"]) });
  expect(sixth.status()).toBe(409);
  expect(((await sixth.json()) as { error: string }).error).toContain("A Cleric of level 1 has room for 5 prepared spells, and 6 are on the sheet.");

  // After a Long Rest the whole list can change; the cantrips still wait for a level.
  await longRest(request, worldId, storyId, sam);
  await page.reload();
  const rested = await openSheet(page, worldId, "Sam Calloway");
  const after = rested.locator("[data-sheet-casting]");
  await expect(after.locator("[data-spell-hold]")).toContainText("They have finished a Long Rest: the spells they have prepared can be changed. Their cantrips stay as saved until they gain a level");
  await expect(takeOff(after, "Light")).toBeDisabled();
  await takeOff(after, "Bless").click();
  await takeOff(after, "Cure Wounds").click();
  await after.locator("[data-spell-choose]").click();
  await chooser.getByLabel("Find by name").fill("command");
  await chooser.getByRole("button", { name: "Add Command" }).click();
  await chooser.getByRole("button", { name: "Done" }).click();
  await rested.getByRole("button", { name: "Save" }).click();
  await expect(rested).toBeHidden();
  const saved = await savedOf(request, worldId, sam);
  expect(saved.casting!.spells.map((s) => s.name)).toEqual([...CANTRIPS, "Guiding Bolt", "Healing Word", "Bane", "Command"]);
  // The steps' choices follow the sheet, for the questions of the next level.
  expect(saved.character!.choices!.spells).toEqual(["Guiding Bolt", "Healing Word", "Bane", "Command"]);

  // That rest is used.
  const used = await openSheet(page, worldId, "Sam Calloway");
  await expect(used.locator("[data-spell-hold]")).toContainText("The spells they have prepared stay as saved until they finish a Long Rest.");
  await expect(takeOff(used, "Command")).toBeDisabled();
});

test("a new level lets a Cleric replace one cantrip, and no prepared spell without a Long Rest", async ({ page, request }) => {
  const { worldId, sam } = await begin(page, request, cleric([...CANTRIPS, ...FOUR], { experience: 300 }));
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await sheet.locator("[data-level-open]").click();
  const rise = sheet.locator("[data-level-up]");
  await expect(rise.locator("[data-level-spell-hold]")).toHaveText("The spells they have prepared stay as saved until they finish a Long Rest. With the new level, one cantrip can be replaced.");

  // The prepared spells that are saved stay ticked. One cantrip can go, and then the others stay.
  for (const name of FOUR) await expect(rise.locator(`[data-maker-spell="${name}"]`)).toBeDisabled();
  await expect(rise.locator('[data-maker-spell="Light"]')).toBeEnabled();
  await rise.locator('[data-maker-spell="Light"]').uncheck();
  await expect(rise.locator('[data-maker-spell="Guidance"]')).toBeDisabled();
  await expect(rise.locator('[data-maker-spell="Sacred Flame"]')).toBeDisabled();
  await rise.locator('[data-maker-spell="Thaumaturgy"]').check();
  // The new level's own place is filled freely.
  await rise.locator('[data-maker-spell="Bane"]').check();
  await rise.locator("[data-level-take]").click();

  // The level is in the boxes and not saved yet: the sheet's own list goes by the new level too.
  await byHand(sheet);
  const casting = sheet.locator("[data-sheet-casting]");
  await expect(casting.locator("[data-spell-hold]")).toContainText("With the new level, one cantrip can be replaced.");
  await expect(takeOff(casting, "Guidance")).toBeDisabled();
  await expect(takeOff(casting, "Thaumaturgy")).toBeEnabled();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  const saved = await savedOf(request, worldId, sam);
  expect(saved.character).toMatchObject({ level: 2 });
  expect(saved.casting!.spells.map((s) => s.name).sort()).toEqual(["Guidance", "Sacred Flame", "Thaumaturgy", ...FOUR, "Bane"].sort());
});

test("a Wizard's prepared spell stays in the spellbook until a Long Rest, and a spell that is only in the book can leave it", async ({ page, request }) => {
  const book = ["Magic Missile", "Mage Armor", "Shield", "Sleep", "Detect Magic", "Identify"];
  const { worldId, storyId, sam } = await begin(page, request, {
    scores: SCORES,
    proficiency: 2,
    vitals,
    casting: { ability: "int", level: 1, slots: [2], spells: ["Fire Bolt", "Light", "Mage Hand", "Magic Missile", "Mage Armor", "Shield", "Sleep"].map((name) => ({ name })), spellbook: book },
    character: { cls: "class:wizard", level: 1, background: null, species: null, choices: { method: "own", scores: SCORES } },
  });
  const sheet = await openSheet(page, worldId, "Sam Calloway");
  const group = sheet.locator("[data-sheet-spellbook]");
  await expect(group.getByRole("button", { name: "Take Shield out of the spellbook" })).toBeDisabled();
  await expect(group.getByRole("button", { name: "Take Identify out of the spellbook" })).toBeEnabled();
  await sheet.getByRole("button", { name: "Cancel" }).click();

  // A Long Rest: the prepared spells change, from the book, and one cantrip with them.
  await longRest(request, worldId, storyId, sam);
  await page.reload();
  const rested = await openSheet(page, worldId, "Sam Calloway");
  const casting = rested.locator("[data-sheet-casting]");
  await expect(casting.locator("[data-spell-hold]")).toContainText("They have finished a Long Rest: the spells they have prepared can be changed. They have finished a Long Rest: one cantrip can be replaced.");
  await takeOff(casting, "Mage Hand").click();
  await expect(takeOff(casting, "Light")).toBeDisabled();
  await takeOff(casting, "Shield").click();
  await rested.locator("[data-sheet-spellbook]").getByRole("button", { name: "Prepare Identify" }).click();
  await rested.getByRole("button", { name: "Save" }).click();
  await expect(rested).toBeHidden();
  expect((await savedOf(request, worldId, sam)).casting!.spells.map((s) => s.name)).toEqual(["Fire Bolt", "Light", "Magic Missile", "Mage Armor", "Sleep", "Identify"]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("what the sheet says of the spells fits the screen", async ({ page, request }) => {
    const { worldId } = await begin(page, request, cleric([...CANTRIPS, ...FOUR]));
    const sheet = await openSheet(page, worldId, "Sam Calloway");
    const casting = sheet.locator("[data-sheet-casting]");
    await casting.locator("[data-spell-hold]").scrollIntoViewIfNeeded();
    await expect(casting.locator("[data-spell-hold]")).toBeVisible();
    const over = await casting.evaluate((el) => {
      const side = document.documentElement.clientWidth;
      const out: string[] = [];
      for (const one of Array.from(el.querySelectorAll<HTMLElement>("label, span, button, li"))) {
        const box = one.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        if (box.left < -1 || box.right > side + 1) out.push(`${(one.textContent ?? "").trim().slice(0, 40)}: ${Math.round(box.left)} to ${Math.round(box.right)}`);
      }
      return { out, wide: document.documentElement.scrollWidth - side };
    });
    expect(over.out).toEqual([]);
    expect(over.wide).toBeLessThanOrEqual(0);
  });
});
