import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { closeOver, composer, finished, json, openStory } from "./helpers.ts";

// The rule book: a Druid's Wild Shape, played with the Beast's own numbers (docs/rulebook.md R75). The forms a Druid
// knows are chosen in the sheet's steps; under Features one of them is taken, and for as long as it lasts the Attack
// form, the Cast form and the fight's own screen go by the Beast's stat block.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

const SCORES = { str: 10, dex: 12, con: 12, int: 10, wis: 16, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const staff = { name: "Quarterstaff", reach: "melee", span: "reach 5 ft.", bonus: 2, damage: [{ count: 1, sides: 6, plus: 0, kind: "Bludgeoning" }], rider: "" };

const IN_FORM = "Sam Calloway is in a Beast's form, and casts no spell in it. Leave the form under Features first.";

/** Sam is a Druid of level 2 with a Quarterstaff and two spells, who chose no forms: they know the four the book recommends. */
async function ready(page: Page, request: APIRequestContext): Promise<{ worldId: string; storyId: number }> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${id("Sam Calloway")}/sheet`, {
      data: {
        scores: SCORES,
        proficiency: 2,
        vitals: { ...vitals, hpMax: 17, ac: 13, initiative: 9 },
        attacks: [staff],
        casting: { ability: "wis", level: 2, slots: [3], spells: [{ name: "Guidance" }, { name: "Cure Wounds" }] },
        character: { cls: "class:druid", level: 2, background: null, species: null, choices: { method: "own", scores: SCORES } },
      },
    }),
  );
  await json(await request.put(`/api/worlds/${at.worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...vitals, hpMax: 40, ac: 13, initiative: 8 }, attacks: [staff] } }));
  await page.reload();
  await finished(page);
  return at;
}

test("a Druid takes a Wolf's form: the attack is the Wolf's Bite, no spell is cast in the form, and leaving it gives their own back", async ({ page, request }) => {
  await ready(page, request);
  const features = page.getByRole("button", { name: "Features", exact: true });
  const uses = page.getByRole("group", { name: "Class features" });

  await features.click();
  await uses.locator('[data-action="wild-shape"] .use-name').click();
  await expect(uses.locator("[data-use-says]")).toContainText("they take the form of a Beast they know, for up to 1 hour, and gain 2 Temporary Hit Points.");
  await expect(uses.locator("[data-use-says]")).toContainText("While the form lasts the app plays the Beast's stat block");
  // Nothing was chosen on the sheet: the four forms the book recommends.
  await expect(uses.locator("[data-use-choice] option")).toHaveText(["Rat (CR 0)", "Riding Horse (CR 1/4)", "Spider (CR 0)", "Wolf (CR 1/4)"]);
  await uses.locator("[data-use-choice]").selectOption({ label: "Wolf (CR 1/4)" });
  await uses.locator("[data-use-go]").click();
  await expect(uses).toHaveCount(0);
  await features.click();
  await expect(uses.locator("[data-use-on]")).toHaveText("On now: Wild Shape (as a Wolf).");
  await expect(uses.locator('[data-counted="wild-shape"]')).toContainText("1 of 2");
  await closeOver(page);
  const taken = page.locator(".book-line").last();
  await expect(taken).toContainText("Sam Calloway takes the shape of a Beast: Wolf.");
  await expect(taken).toContainText("As a Wolf: Armor Class 12, Speed 40 feet. Attacks: Bite +4.");

  // The Wolf's Bite, with the Wolf's own bonus, in place of the Quarterstaff. An Unarmed Strike goes by the Wolf's Strength 14.
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  const attack = page.getByRole("form", { name: "Attack" });
  await expect(attack.getByRole("group", { name: "With" }).locator("button")).toHaveText(["Bite+4, 1d6 + 2 Piercing", "Unarmed Strike+4, 3 Bludgeoning"]);
  await expect(attack.locator("[data-attack-plan]")).toContainText("d20 +4 against Armor Class 13. A hit deals 1d6 + 2 Piercing.");
  await attack.getByRole("button", { name: "Roll the attack" }).click();
  const blow = page.locator("[data-attack]").last();
  await expect(blow).toHaveAttribute("data-attack", "hit");
  await expect(blow).toContainText("Bite");

  // The Cast form says why before anything is pressed.
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const cast = page.getByRole("form", { name: "Cast" });
  await expect(cast.locator("[data-cast-barred]")).toHaveText(IN_FORM);
  await expect(cast.getByRole("button", { name: "Cast it" })).toBeDisabled();
  await closeOver(page);

  // Back in their own shape, the Quarterstaff and their spells are theirs again.
  await features.click();
  await uses.locator('[data-action="wild-shape-end"] .use-name').click();
  await uses.locator("[data-use-go]").click();
  await expect(uses).toHaveCount(0);
  await features.click();
  await expect(uses.locator('[data-action="wild-shape"]')).toBeVisible();
  await expect(uses.locator("[data-use-on]")).toHaveCount(0);
  await closeOver(page);
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  await expect(attack.getByRole("group", { name: "With" }).locator("button")).toHaveText(["Quarterstaff+2, 1d6 Bludgeoning", "Unarmed Strike+2, 1 Bludgeoning"]);
  await closeOver(page);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await expect(cast.getByRole("group", { name: "Which spell" })).toBeVisible();
  await expect(cast.locator("[data-cast-barred]")).toHaveCount(0);
});

test("in a fight the form costs the Bonus Action, the Wolf's Speed and Bite are what the turn has, and no spell can be pressed", async ({ page, request }) => {
  await ready(page, request);
  await composer(page).fill("I step into the yard. This comes to blows: against Goblin Warrior; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-left="Move"]')).toHaveText("Move 30 feet");

  await button(page, "Features").click();
  await page.locator('[data-action="wild-shape"] .use-name').click();
  await page.locator("[data-use-choice]").selectOption({ label: "Wolf (CR 1/4)" });
  await page.locator("[data-use-go]").click();
  await expect(page.locator('[data-left="Bonus Action"]')).toHaveText("Bonus Action used");
  await expect(page.locator('[data-left="Move"]')).toHaveText("Move 40 feet");

  // No spell in the form: each says why, and none can be pressed.
  await button(page, "Cast").click();
  const spells = screen(page).getByRole("group", { name: "Which spell" });
  for (const name of ["Guidance", "Cure Wounds"]) {
    const spell = spells.getByRole("button", { name: new RegExp(`^${name}`) });
    await expect(spell).toBeDisabled();
    await expect(spell).toContainText("Not now");
    await expect(spell).toHaveAttribute("title", IN_FORM);
  }

  await button(page, "Attack").click();
  await expect(screen(page).getByRole("button", { name: /^Bite/ })).toHaveAttribute("aria-pressed", "true");
  await expect(screen(page).getByRole("button", { name: /^Quarterstaff/ })).toHaveCount(0);
  await card(page, "Goblin Warrior").click();
  await expect(screen(page).locator("[data-attack]").last()).toContainText("Sam Calloway hits Goblin Warrior with Bite. 5 Piercing damage.");
});

test("the forms a Druid knows are chosen in the sheet's steps, and Wild Shape offers those", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));

  await page.goto(`/#/world/${worldId}/people`);
  await page.getByRole("button", { name: /^Sam Calloway/ }).first().click();
  await page.locator("[data-person-class-open]").click();
  const sheet = page.getByRole("dialog", { name: "Sam Calloway's sheet" });
  const start = sheet.locator("[data-sheet-from-class]");
  await field(start, "Class").selectOption({ label: "Druid" });
  await field(start, "Level").fill("2");
  await field(start, "Background").selectOption({ label: "Acolyte" });
  await field(start, "Species").selectOption({ label: "Human" });
  await start.getByRole("button", { name: "Make the choices step by step" }).click();
  const maker = sheet.locator("[data-maker]");

  // Every Beast of Challenge Rating 1/4 or lower that does not fly, and four of them to choose.
  const forms = maker.locator('[data-pick="forms"]');
  await expect(forms).toContainText("4 Beast forms they know, of Challenge Rating 1/4 or lower and without a Fly Speed.");
  await expect(forms).toContainText("Until one is chosen they know the Rat, the Riding Horse, the Spider and the Wolf, which the book recommends.");
  await expect(forms.locator("[data-pick-option]")).toHaveCount(39);
  await expect(forms.locator("[data-pick-count]")).toContainText("0 of 4 chosen.");
  await expect(forms.locator('[data-pick-option="creature:brown-bear"]')).toHaveCount(0);
  await expect(forms.locator('[data-pick-option="creature:eagle"]')).toHaveCount(0);
  for (const id of ["creature:giant-badger", "creature:panther", "creature:wolf", "creature:constrictor-snake"]) await forms.locator(`[data-pick-option="${id}"] input`).check();
  await expect(forms.locator("[data-pick-count]")).toContainText("4 of 4 chosen");
  // A fifth has no room.
  await expect(forms.locator('[data-pick-option="creature:rat"] input')).toBeDisabled();
  await maker.locator("[data-maker-take]").click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  const saved = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
  expect(saved.character).toMatchObject({ level: 2, choices: { picks: { forms: ["creature:giant-badger", "creature:panther", "creature:wolf", "creature:constrictor-snake"] } } });

  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await page.getByRole("button", { name: "Features", exact: true }).click();
  const uses = page.getByRole("group", { name: "Class features" });
  await uses.locator('[data-action="wild-shape"] .use-name').click();
  await expect(uses.locator("[data-use-choice] option")).toHaveText(["Constrictor Snake (CR 1/4)", "Giant Badger (CR 1/4)", "Panther (CR 1/4)", "Wolf (CR 1/4)"]);
});
