import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { closeOver, finished, json, makeFrom, makerPage, openRoll, openSheet, openStory, quickStart } from "./helpers.ts";

// The rule book: what playing the classes by hand found wanting.
//
// Save never loses a class without a word. A class chosen on a sheet, the
// answers of the steps, what someone was only said to be, and a level being
// gone up to are not in the sheet's boxes until their own button is pressed.
// Save presses it itself and keeps the sheet; when something still stops it,
// Save says what, and keeps nothing.
//
// Where spells are chosen, each says what kind of spell it is and opens the
// rule book's own words. Under Features, a name that is pressed looks like
// the app's other words to press, and what only counts does not. And the
// panels say where a sheet is now: on the person's own page.

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

async function people(request: APIRequestContext, worldId: string): Promise<(name: string) => number> {
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  return (name) => world.people.find((p) => p.name === name)!.id;
}

const sheetsOf = async (request: APIRequestContext, worldId: string): Promise<RulebookWorldView["sheets"]> => (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets;
/** Leaves the pages without putting them on the sheet: what was answered is kept while the sheet is open. */
const closePages = (page: Page): Promise<void> => page.getByRole("dialog", { name: /^Make / }).getByRole("button", { name: "Close" }).click();
const save = (sheet: Locator): Locator => sheet.getByRole("button", { name: "Save", exact: true });
const SCORES = { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 };
const vitals = (hpMax: number) => ({ hpMax, ac: 16, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 1, die: 10 } });

test("a class chosen on a sheet is kept by Save alone, and a level that is no number stops it", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const sam = (await people(request, worldId))("Sam Calloway");
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const start = await quickStart(sheet);
  // Nothing chosen: nothing waits, and nothing is said.
  await expect(sheet.locator("[data-sheet-waiting]")).toHaveCount(0);
  await field(start, "Class").selectOption({ label: "Fighter" });
  await field(start, "Level").fill("3");
  await expect(sheet.locator("[data-sheet-waiting]")).toHaveText(
    "Save fills the sheet as a level 3 Fighter with the rule book's suggestions, and keeps it. To make each choice yourself first, use the pages.",
  );

  // A level that is no level: Save says so and keeps nothing.
  await field(start, "Level").fill("0");
  await expect(sheet.locator("[data-sheet-waiting]")).toHaveCount(0);
  await save(sheet).click();
  await expect(sheet.locator("[data-sheet-error]")).toHaveText("Nothing is saved yet. Fighter cannot go onto the sheet as it stands. Their level should be a whole number from 1 to 20.");
  expect((await sheetsOf(request, worldId))[sam]).toBeUndefined();

  // Neither "Fill the sheet" nor the steps is pressed: Save alone keeps the class.
  await field(start, "Level").fill("3");
  await save(sheet).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('[data-level-of="Sam Calloway"]')).toHaveText("Level 3 Fighter. 0 Experience Points.");
  const saved = (await sheetsOf(request, worldId))[sam]!;
  expect(saved.character).toMatchObject({ cls: "class:fighter", level: 3, background: null, species: null, choices: null });
  expect(saved.vitals).toMatchObject({ hitDice: { count: 3, die: 10 } });
  expect(saved.saves).toEqual(["str", "con"]);
});

test("the answers of the steps are kept by Save alone, and a choice against the book stops it", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const sam = (await people(request, worldId))("Sam Calloway");
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const maker = await makeFrom(sheet, { cls: "Fighter", level: "1", background: "Soldier", species: "Human" });
  await expect(maker).toBeVisible();
  await expect(sheet.locator("[data-sheet-waiting]")).toHaveText("Save puts a level 1 Fighter, Soldier, Human on the sheet as the pages have them, and keeps it.");

  // One point too many: "Put it on the sheet" is refused, and so is Save, in the steps' own words.
  await maker.locator('[data-maker-method="points"]').check();
  await maker.locator('[data-maker-score="int"]').fill("9");
  await makerPage(maker, "check");
  await expect(maker.locator("[data-maker-take]")).toBeDisabled();
  await closePages(page);
  await expect(sheet.locator("[data-sheet-waiting]")).toHaveCount(0);
  await save(sheet).click();
  await expect(sheet.locator("[data-sheet-error]")).toHaveText(
    "Nothing is saved yet. A level 1 Fighter, Soldier, Human cannot go onto the sheet as it stands. Those scores cost 28 points, and the book gives 27.",
  );
  expect((await sheetsOf(request, worldId))[sam]).toBeUndefined();

  // Mended, with some answers given and others left open: Save keeps the class and every answer.
  await sheet.locator("[data-maker-open-steps]").click();
  await makerPage(maker, "scores");
  await maker.locator('[data-maker-method="array"]').check();
  await makerPage(maker, "skills");
  await maker.locator('[data-maker-skill="perception"]').check();
  await maker.locator('[data-maker-skill="survival"]').check();
  await makerPage(maker, "gear");
  await maker.locator('[data-maker-equipment="class-A"]').check();
  await makerPage(maker, "options");
  await maker.locator('[data-pick="style"] [data-pick-option="defense"] input').check();
  await makerPage(maker, "check");
  await expect(maker.locator("[data-maker-take]")).toBeEnabled();
  await closePages(page);
  await save(sheet).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('[data-level-of="Sam Calloway"]')).toHaveText("Level 1 Fighter. 0 Experience Points.");
  const saved = (await sheetsOf(request, worldId))[sam]!;
  expect(saved.character).toMatchObject({ cls: "class:fighter", level: 1, background: "background:soldier", species: "species:human" });
  expect(saved.character?.choices?.classSkills).toEqual(["perception", "survival"]);
  expect(saved.character?.choices?.equipment[0]).toBe("A");
  expect(saved.character?.choices?.picks).toMatchObject({ style: ["defense"] });
  // Chain Mail, and 1 more for the Defense style.
  expect(saved.vitals).toMatchObject({ ac: 17, hitDice: { count: 1, die: 10 } });
});

test("a level being gone up to is kept by Save alone, and a die that cannot be stops it", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const sam = (await people(request, worldId))("Sam Calloway");
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
      data: { scores: SCORES, proficiency: 2, saves: ["str", "con"], vitals: vitals(12), experience: 300, character: { cls: "class:fighter", level: 1, background: null, species: null, choices: null } },
    }),
  );
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await expect(sheet.locator("[data-level-open]")).toHaveText("Go up to level 2");
  await sheet.locator("[data-level-open]").click();
  const rise = sheet.locator("[data-level-up]");
  await expect(rise.locator("[data-level-changes] li")).toHaveText(["Level 1 to 2.", "Hit Points 12 to 20.", "Hit Point Dice 1 to 2."]);
  await expect(sheet.locator("[data-sheet-waiting]")).toHaveText('Save takes them up to level 2 as it stands here, and keeps it. "Not now" leaves them at level 1.');

  // A d10 cannot show an 11: the inner button is refused, and so is Save.
  await rise.locator("[data-level-rolled]").fill("11");
  await expect(rise.locator("[data-level-take]")).toBeDisabled();
  await save(sheet).click();
  await expect(sheet.locator("[data-sheet-error]")).toHaveText("Nothing is saved yet. Level 2 cannot go onto the sheet as it stands. A d10 Hit Point Die shows a whole number from 1 to 10.");
  expect((await sheetsOf(request, worldId))[sam]!.character?.level).toBe(1);

  // The die as rolled at the table, a 3 and 2 for Constitution: Save takes them up and keeps it.
  await rise.locator("[data-level-rolled]").fill("3");
  await save(sheet).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('[data-level-of="Sam Calloway"]')).toHaveText("Level 2 Fighter. 300 Experience Points.");
  const saved = (await sheetsOf(request, worldId))[sam]!;
  expect(saved.character?.level).toBe(2);
  expect(saved.vitals).toMatchObject({ hpMax: 17, hitDice: { count: 2, die: 10 } });

  // "Not now" closes it, and then nothing waits: Save keeps the sheet as it is.
  await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: { ...saved, experience: 900 } }));
  await page.reload();
  const again = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await again.locator("[data-level-open]").click();
  await expect(again.locator("[data-sheet-waiting]")).toContainText("Save takes them up to level 3");
  await again.locator("[data-level-up]").getByRole("button", { name: "Not now" }).click();
  await expect(again.locator("[data-sheet-waiting]")).toHaveCount(0);
  await save(again).click();
  await expect(again).toHaveCount(0);
  expect((await sheetsOf(request, worldId))[sam]!.character?.level).toBe(2);
});

test("a sheet with numbers and no class: a class that would fill it anew is asked about once, and only saying what they are changes nothing else", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const id = await people(request, worldId);
  const sam = id("Sam Calloway");
  const sarah = id("Sarah");
  // Played Light: a sheet is scores and proficiencies.
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "light" } }));
  for (const who of [sam, sarah]) await json(await request.put(`/api/worlds/${worldId}/people/${who}/sheet`, { data: { scores: SCORES, proficiency: 3, skills: ["stealth"] } }));

  // A class chosen where it fills the sheet: the first Save keeps nothing and says what the second would do.
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await field(await quickStart(sheet), "Class").selectOption({ label: "Wizard" });
  await save(sheet).click();
  await expect(sheet.locator("[data-sheet-error]")).toContainText("Nothing is saved yet. You chose a level 1 Wizard above, and saving fills this sheet anew from the class: the numbers it has now are replaced. Press Save again to do that.");
  let saved = (await sheetsOf(request, worldId))[sam]!;
  expect(saved.character).toBeUndefined();
  expect(saved.proficiency).toBe(3);
  await save(sheet).click();
  await expect(sheet).toHaveCount(0);
  saved = (await sheetsOf(request, worldId))[sam]!;
  expect(saved.character).toMatchObject({ cls: "class:wizard", level: 1 });
  expect(saved.proficiency).toBe(2);
  expect(saved.saves).toEqual(["int", "wis"]);

  // Only said to be a class and a level, with its own button never pressed: Save keeps that, and every number stays.
  const other = await openSheet(page, worldId, "Sarah", { folded: true });
  await other.locator("[data-what-class]").selectOption({ label: "Rogue" });
  await other.locator("[data-what-level]").fill("4");
  await expect(other.locator("[data-sheet-waiting]")).toHaveText("Save keeps them as a level 4 Rogue. Nothing else on the sheet changes.");
  await save(other).click();
  await expect(other).toHaveCount(0);
  const kept = (await sheetsOf(request, worldId))[sarah]!;
  expect(kept.character).toMatchObject({ cls: "class:rogue", level: 4, choices: null });
  expect(kept).toMatchObject({ scores: SCORES, proficiency: 3, skills: ["stealth"] });
});

test("where spells are chosen, each says what it is and opens the rule book's own words for it", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const maker = await makeFrom(sheet, { cls: "Wizard", level: "1", background: "Sage", species: "Orc" });
  await makerPage(maker, "spells");
  // The start of what a spell does is told before anything is chosen.
  await expect(maker.locator('[data-spell-about="Fire Bolt"]').first()).toContainText("You hurl a mote of fire at a creature or an object within range.");

  // A cantrip and a spell of level 1: school, casting time, range and duration, as the book heads them.
  await expect(maker.locator('[data-spell-facts="Fire Bolt"]')).toHaveText("Evocation. Action; 120 feet; Instantaneous.");
  await expect(maker.locator('[data-spell-facts="Mage Armor"]')).toHaveText("Abjuration. Action; Touch; 8 hours.");
  await expect(maker.locator('[data-spell-facts="Detect Magic"]')).toHaveText("Divination. Action or Ritual; Self; Concentration, up to 10 minutes.");
  // A Reaction's long "which you take when" is left to the spell's own words.
  await expect(maker.locator('[data-spell-facts="Shield"]')).toHaveText("Abjuration. Reaction; Self; 1 round.");

  // The book's own words open under the spell, with the credit the book asks for, and opening one closes no other.
  await expect(maker.locator("[data-spell-words]")).toHaveCount(0);
  await maker.locator('[data-spell-read="Fire Bolt"]').click();
  const words = maker.locator('[data-spell-words="Fire Bolt"]');
  await expect(words).toContainText("Fire Bolt, page 132 of the rule book.");
  await expect(words).toContainText("You hurl a mote of fire at a creature or an object within range.");
  await expect(words.locator("[data-rule-credit]")).toContainText("System Reference Document 5.2.1");
  await expect(maker.locator('[data-spell-read="Fire Bolt"]')).toHaveAttribute("aria-expanded", "true");
  await maker.locator('[data-spell-read="Shield"]').click();
  await expect(maker.locator("[data-spell-words]")).toHaveCount(2);
  await expect(maker.locator('[data-spell-words="Shield"]')).toContainText("which you take when you are hit by an attack roll");
  for (const name of ["Shield", "Fire Bolt"]) await maker.locator(`[data-spell-words="${name}"] [data-spell-words-close]`).click();
  await expect(maker.locator("[data-spell-words]")).toHaveCount(0);

  // Reading changes nothing that is chosen, and the box still ticks.
  await expect(maker.locator("[data-maker-cantrips]")).toHaveText("0 of 3 chosen.");
  await maker.locator('[data-maker-spell="Fire Bolt"]').check();
  await expect(maker.locator("[data-maker-cantrips]")).toHaveText("1 of 3 chosen.");
});

test("under Features a name to press is underlined and what only counts is not, and the panels say where a sheet is", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  const sam = id("Sam Calloway");
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
      data: { scores: SCORES, proficiency: 2, saves: ["str", "con"], vitals: vitals(20), character: { cls: "class:fighter", level: 2, background: null, species: null, choices: null } },
    }),
  );
  // The story is on the screen already: read it again, now that the world is played by the book.
  await page.reload();
  await finished(page);
  await page.getByRole("button", { name: "Features", exact: true }).click();
  const uses = page.getByRole("group", { name: "Class features" });
  await expect(uses.locator('[data-use-head="left"]')).toHaveText("What is left: counted by the app, and nothing here is pressed.");
  await expect(uses.locator('[data-use-head="use"]')).toHaveText("What can be used: press a name to read what it will do. Nothing happens until you press Use.");
  const line = (part: Locator): Promise<string> => part.evaluate((el) => getComputedStyle(el).textDecorationLine);
  expect(await line(uses.locator('[data-action="second-wind"] .use-name > span').first())).toBe("underline");
  expect(await line(uses.locator('[data-counted="second-wind"] > span').first())).toBe("none");
  await closeOver(page);

  // The Check panel sends you to the People page for a sheet, where sheets are now.
  await openRoll(page);
  const check = page.getByRole("form", { name: "Roll a check" });
  await expect(check).toContainText("A sheet opens from the person's own page, on the world's Characters page.");
  await expect(check.getByRole("link", { name: "the world's Characters page" })).toHaveAttribute("href", `#/world/${worldId}/story/${storyId}/people`);
});
