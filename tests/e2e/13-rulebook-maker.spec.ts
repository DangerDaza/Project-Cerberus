import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { chooseMasteries, byHand, json, openSheet, openStory } from "./helpers.ts";

// The rule book: a character is made step by step under "start from a class",
// each of the book's choices by picking, and what comes out is a sheet whose
// every box can still be changed by hand before Save.

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

async function samOf(request: APIRequestContext, worldId: string): Promise<number> {
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  return world.people.find((p) => p.name === "Sam Calloway")!.id;
}

/** Opens Sam's sheet, picks the four boxes of "start from a class", and opens the steps. */
async function openSteps(page: Page, worldId: string, from: { cls: string; level: string; background: string; species: string }): Promise<{ sheet: Locator; maker: Locator }> {
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const start = sheet.locator("[data-sheet-from-class]");
  const steps = start.getByRole("button", { name: "Make the choices step by step" });
  await expect(steps).toBeDisabled();
  await field(start, "Class").selectOption({ label: from.cls });
  await field(start, "Level").fill(from.level);
  await field(start, "Background").selectOption({ label: from.background });
  await field(start, "Species").selectOption({ label: from.species });
  await steps.click();
  return { sheet, maker: sheet.locator("[data-maker]") };
}

test("a character is made step by step from the rule book, and the sheet can still be changed by hand", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const sam = await samOf(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const { sheet, maker } = await openSteps(page, worldId, { cls: "Fighter", level: "1", background: "Soldier", species: "Human" });

  // Nothing is chosen yet, and it says what is.
  await expect(maker.locator("[data-maker-open] li")).toHaveText([
    "Scores: a Soldier raises Strength, Dexterity and Constitution, one of them by 2 and another by 1, or all three by 1.",
    "Skills: 2 more skills from the class's list.",
    "Skills: the one a Human is proficient in besides.",
    "Weapon Mastery: 3 more to choose.",
    "Fighting Style: 1 more to choose.",
    "Tools: 1 more for Soldier.",
    "Equipment: Fighter's starting equipment, A, B or C.",
    "Equipment: Soldier's starting equipment, A or B.",
    "Species: Size.",
    "Species: An Origin feat.",
  ]);

  // The scores: the Standard Array where the book suggests it for a Fighter. Taking a number another ability has swaps the two.
  await expect(maker.locator('[data-maker-score="str"]')).toHaveValue("15");
  await maker.locator('[data-maker-score="str"]').selectOption("14");
  await expect(maker.locator('[data-maker-score="dex"]')).toHaveValue("15");
  await maker.locator('[data-maker-score="str"]').selectOption("15");
  await expect(maker.locator('[data-maker-score="dex"]')).toHaveValue("14");

  // Point Cost counts by the book's table, and one point too many is refused.
  await maker.locator("[data-maker-method]").selectOption("points");
  await expect(maker.locator("[data-maker-points]")).toHaveText("27 of 27 points spent.");
  await maker.locator('[data-maker-score="int"]').fill("9");
  await expect(maker.locator("[data-maker-points]")).toHaveText("28 of 27 points spent.");
  await expect(maker.getByText("Those scores cost 28 points, and the book gives 27.")).toBeVisible();
  await expect(maker.locator("[data-maker-take]")).toBeDisabled();
  await maker.locator("[data-maker-method]").selectOption("array");
  await expect(maker.locator("[data-maker-take]")).toBeEnabled();

  // What the background raises.
  await maker.locator("[data-maker-raise]").selectOption("2-1");
  await maker.locator("[data-maker-raise-two]").selectOption("str");
  await expect(maker.locator("[data-maker-raise-one] option")).toHaveText(["Choose", "Dexterity", "Constitution"]);
  await maker.locator("[data-maker-raise-one]").selectOption("con");
  await expect(maker.locator("[data-maker-scores]")).toHaveText(
    "As they stand: Strength 17 (+3), Dexterity 14 (+2), Constitution 14 (+2), Intelligence 8 (−1), Wisdom 10 (+0), Charisma 12 (+1).",
  );

  // Skills: two from the class's list, and no third. What the background gives is ticked already.
  await expect(maker.locator('[data-maker-skill="athletics"]')).toBeChecked();
  await expect(maker.locator('[data-maker-skill="athletics"]')).toBeDisabled();
  await maker.locator('[data-maker-skill="perception"]').check();
  await maker.locator('[data-maker-skill="survival"]').check();
  await expect(maker.locator('[data-maker-skill="acrobatics"]')).toBeDisabled();
  // A Human's one more: any skill they do not have yet.
  await expect(maker.locator('[data-maker-species-skill] option[value="perception"]')).toHaveCount(0);
  await maker.locator("[data-maker-species-skill]").selectOption("insight");
  // A Soldier's one kind of Gaming Set.
  await maker.locator('[data-maker-tool="background-0"]').selectOption("dice");

  // Starting equipment: armour makes the Armor Class, weapons become attacks.
  await expect(maker.locator("[data-maker-vitals]")).toHaveText("Armor Class 12, Hit Points 12, Initiative +2, Proficiency Bonus +2.");
  await maker.locator('[data-maker-equipment="class-A"]').check();
  await maker.locator('[data-maker-equipment="background-A"]').check();
  await expect(maker.locator("[data-maker-vitals]")).toHaveText("Armor Class 16, Hit Points 12, Initiative +2, Proficiency Bonus +2.");
  await expect(maker.locator("[data-maker-attacks] li")).toHaveText([
    "Greatsword: +5 to hit, reach 5 ft. 2d6 + 3 Slashing.",
    "Flail: +5 to hit, reach 5 ft. 1d8 + 3 Bludgeoning.",
    "Javelin: +5 to hit, reach 5 ft. or range 30/120 ft. 1d6 + 3 Piercing.",
    "Spear: +5 to hit, reach 5 ft. or range 20/60 ft. 1d6 + 3 Piercing.",
    "Shortbow: +4 to hit, range 80/320 ft. 1d6 + 2 Piercing.",
  ]);
  // What a Fighter chooses for themselves: a Fighting Style, and the three kinds of weapon whose mastery they use.
  await maker.locator('[data-pick="style"] [data-pick-option="great-weapon-fighting"] input').check();
  await chooseMasteries(maker, ["Greatsword", "Flail", "Javelin"]);
  // What a Human chooses: their size and an Origin feat.
  await maker.locator('[data-pick="size"] [data-pick-option="medium"] input').check();
  await maker.locator('[data-pick="feat"] [data-pick-option="alert"] input').check();
  await expect(maker.locator("[data-maker-open]")).toHaveCount(0);
  await expect(maker.locator("[data-maker-done]")).toBeVisible();

  // Onto the sheet. Nothing is saved yet, and every box is the sheet's own.
  await maker.locator("[data-maker-take]").click();
  const taken = sheet.locator("[data-sheet-taken]");
  await expect(taken).toContainText(/Filled from a level 1 Fighter, Soldier, Human, page \d+ of the rule book\. Not saved yet\./);
  await expect(taken).toContainText("The scores are the Standard Array, placed as the book suggests for a Fighter. Soldier raised Strength by 2 and Constitution by 1.");
  await expect(taken).toContainText("Armor Class is 16 in Chain Mail.");
  await expect(taken).not.toContainText("chooses 2 skills");
  // The sheet's own boxes, behind the fold for changes by hand.
  await byHand(sheet);
  const scores = sheet.getByRole("group", { name: "Ability scores" });
  await expect(field(scores, "Strength")).toHaveValue("17");
  await expect(field(sheet, "Armor Class")).toHaveValue("16");
  const proficient = sheet.getByRole("group", { name: "Skills they are proficient in" });
  for (const name of ["Athletics", "Insight", "Intimidation", "Perception", "Survival"]) await expect(proficient.getByLabel(name)).toBeChecked();
  await expect(proficient.getByRole("checkbox", { checked: true })).toHaveCount(5);
  expect((await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]).toBeUndefined();

  // Still theirs to change by hand: a score typed over, then Save.
  await field(scores, "Charisma").fill("13");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  const saved = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
  expect(saved.scores).toEqual({ str: 17, dex: 14, con: 14, int: 8, wis: 10, cha: 13 });
  expect(saved.skills).toEqual(["athletics", "insight", "intimidation", "perception", "survival"]);
  expect(saved.tools).toEqual(["dice"]);
  expect(saved.vitals).toMatchObject({ ac: 16, hpMax: 12, initiative: 2 });
  expect(saved.attacks!.map((a) => a.name)).toEqual(["Greatsword", "Flail", "Javelin", "Spear", "Shortbow"]);
});

test("on a phone, a spellcaster's steps fit the screen and their spells reach the sheet", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { worldId } = await openStory(page, request);
  const sam = await samOf(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const { sheet, maker } = await openSteps(page, worldId, { cls: "Wizard", level: "3", background: "Sage", species: "Elf" });

  // A Wizard of level 3: three cantrips, a spellbook of ten spells, and six prepared spells of level 1 and 2 from it, by the class's own table.
  await expect(maker.locator("[data-maker-cantrips]")).toHaveText("0 of 3 chosen.");
  await expect(maker.locator("[data-maker-spellbook]")).toContainText("0 of 10 chosen.");
  await expect(maker.locator("[data-maker-prepared]")).toHaveText("0 of 6 chosen, of level 1 to 2, from the spellbook. Choose the spellbook first: its spells are offered here.");
  for (const name of ["Fire Bolt", "Light", "Mage Hand"]) await maker.locator(`[data-maker-spell="${name}"]`).check();
  await expect(maker.locator('[data-maker-spell="Mending"]')).toBeDisabled();
  // The spellbook first: a spell that is not in it is not offered to prepare.
  await expect(maker.locator('[data-maker-spell="Magic Missile"]')).toHaveCount(0);
  for (const name of ["Magic Missile", "Shield", "Detect Magic"]) await maker.locator(`[data-maker-book="${name}"]`).check();
  // The spells of level 2 are folded until asked for.
  await expect(maker.locator('[data-maker-book="Misty Step"]')).toBeHidden();
  await maker.locator('[data-maker-book-level="2"] > summary').click();
  await maker.locator('[data-maker-book="Misty Step"]').check();
  await expect(maker.locator("[data-maker-spellbook]")).toContainText("4 of 10 chosen.");
  for (const name of ["Magic Missile", "Shield"]) await maker.locator(`[data-maker-spell="${name}"]`).check();
  await expect(maker.locator('[data-maker-spell="Misty Step"]')).toBeHidden();
  await maker.locator('[data-maker-spell-level="2"] > summary').click();
  await maker.locator('[data-maker-spell="Misty Step"]').check();
  await expect(maker.locator("[data-maker-prepared]")).toHaveText("3 of 6 chosen, of level 1 to 2, from the spellbook.");
  // An Elf's one skill is one of three, and a Sage's Arcana and History are given.
  await expect(maker.locator("[data-maker-species-skill] option")).toHaveText(["Not chosen yet", "Insight", "Perception", "Survival"]);
  await expect(maker.locator("[data-maker-open]")).toContainText("Spellbook: 6 more spells of level 1 to 2.");
  await expect(maker.locator("[data-maker-open]")).toContainText("Spells: 3 more spells of level 1 to 2 from the spellbook.");

  // Nothing runs off the side of the screen.
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide).toBeLessThanOrEqual(0);
  for (const part of [maker.locator('[data-maker-step="scores"]'), maker.locator('[data-maker-step="spells"]'), maker.locator('[data-maker-step="result"]'), maker.locator("[data-maker-take]")]) {
    const box = (await part.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }

  // With choices still open it goes onto the sheet all the same, and each open one is a line to do by hand.
  await maker.locator("[data-maker-take]").click();
  const taken = sheet.locator("[data-sheet-taken]");
  await expect(taken).toContainText("Still to choose. Spells: 3 more spells of level 1 to 2 from the spellbook.");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  const saved = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
  expect(saved.casting).toMatchObject({ ability: "int", level: 3 });
  expect(saved.casting!.spells.map((s) => s.name)).toEqual(["Fire Bolt", "Light", "Mage Hand", "Magic Missile", "Shield", "Misty Step"]);
  expect(saved.casting!.spellbook).toEqual(["Magic Missile", "Shield", "Detect Magic", "Misty Step"]);
});

test("in a world played Light the steps ask for no equipment and no spells, and the rest reaches the sheet", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const sam = await samOf(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "light" } }));
  const { sheet, maker } = await openSteps(page, worldId, { cls: "Bard", level: "2", background: "Acolyte", species: "Human" });

  // Light keeps scores and proficiencies. What a fight needs is neither asked for nor counted as still to choose.
  await expect(maker.locator("[data-maker-step]")).toHaveCount(5);
  await expect(maker.locator('[data-maker-step="equipment"]')).toHaveCount(0);
  await expect(maker.locator('[data-maker-step="spells"]')).toHaveCount(0);
  await expect(maker.locator("[data-maker-vitals]")).toHaveCount(0);
  await expect(maker.locator("[data-maker-open]")).not.toContainText("Equipment");
  await expect(maker.locator("[data-maker-open]")).not.toContainText("Spells");

  // A Bard: any three skills, three instruments, and Expertise in two skills at level 2.
  for (const id of ["deception", "performance", "persuasion"]) await maker.locator(`[data-maker-skill="${id}"]`).check();
  await maker.locator('[data-maker-tool="class-0"]').selectOption("lute");
  await maker.locator('[data-maker-tool="class-1"]').selectOption("drum");
  // An instrument already taken is not offered twice.
  await expect(maker.locator('[data-maker-tool="class-2"] option[value="lute"]')).toHaveCount(0);
  await maker.locator('[data-maker-tool="class-2"]').selectOption("flute");
  await maker.locator('[data-maker-expertise="performance"]').check();
  await maker.locator('[data-maker-expertise="persuasion"]').check();
  await expect(maker.locator('[data-maker-expertise="deception"]')).toBeDisabled();
  await maker.locator("[data-maker-raise]").selectOption("1-1-1");
  await maker.locator("[data-maker-species-skill]").selectOption("stealth");
  // What a Human chooses: their size and an Origin feat.
  await maker.locator('[data-pick="size"] [data-pick-option="medium"] input').check();
  await maker.locator('[data-pick="feat"] [data-pick-option="alert"] input').check();
  await expect(maker.locator("[data-maker-done]")).toBeVisible();

  await maker.locator("[data-maker-take]").click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  const saved = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
  expect(saved.skills).toEqual(["deception", "insight", "performance", "persuasion", "religion", "stealth"]);
  expect(saved.expertise).toEqual(["performance", "persuasion"]);
  expect([...saved.tools].sort()).toEqual(["calligraphers-supplies", "drum", "flute", "lute"]);
  expect(saved.features).toEqual(["jack-of-all-trades"]);
  expect(saved.attacks ?? []).toEqual([]);
});

test.describe("on a small touch screen", () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

  test("every box to tick, fold to open and button in the steps is tall enough for a finger, and nothing runs off the side", async ({ page, request }) => {
    const { worldId } = await openStory(page, request);
    await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
    // A Cleric of level 3 has boxes to tick, equipment to pick one of, and spells folded by level.
    const { maker } = await openSteps(page, worldId, { cls: "Cleric", level: "3", background: "Acolyte", species: "Human" });
    await expect(maker.locator("[data-maker-skill]").first()).toBeVisible();
    await expect(maker.locator("[data-maker-equipment]").first()).toBeVisible();
    await expect(maker.locator("[data-maker-spell-level] > summary").first()).toBeVisible();

    const found = await maker.evaluate((el) => {
      const side = document.documentElement.clientWidth;
      const short: string[] = [];
      const over: string[] = [];
      let pressed = 0;
      for (const part of Array.from(el.querySelectorAll<HTMLElement>("label, summary, button"))) {
        const box = part.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        // A label takes the finger only where it holds a box to tick or a choice of one.
        if (part.tagName === "LABEL" && !part.querySelector('input[type="checkbox"], input[type="radio"]')) continue;
        pressed += 1;
        const words = (part.textContent ?? "").trim().slice(0, 40);
        if (box.height < 44) short.push(`${words}: ${Math.round(box.height)}`);
        if (box.left < -0.5 || box.right > side + 0.5) over.push(words);
      }
      return { pressed, short, over, wide: document.documentElement.scrollWidth - side };
    });
    expect(found.pressed).toBeGreaterThan(20);
    expect(found.short).toEqual([]);
    expect(found.over).toEqual([]);
    expect(found.wide).toBeLessThanOrEqual(0);
  });
});
