import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { choose, closeOver, finished, json, openSheet, openStory } from "./helpers.ts";

// The rule book: a Wizard's spellbook (docs/rulebook.md R77). The book is chosen in the steps before the prepared
// spells, which are offered from it alone; a Ritual in the book is cast straight from it without being prepared; and
// Memorize Spell swaps one prepared spell for another of the book once a Short Rest has ended.
//
// The test server's d20 always comes up 12 and every other die 3.

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

const bookLines = (page: Page) => page.locator(".book-line");

async function samOf(request: APIRequestContext, worldId: string): Promise<number> {
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  return world.people.find((p) => p.name === "Sam Calloway")!.id;
}

const SIX = ["Detect Magic", "Feather Fall", "Mage Armor", "Magic Missile", "Sleep", "Thunderwave"];
const SCORES = { str: 10, dex: 14, con: 14, int: 16, wis: 12, cha: 10 };
const PREPARED = ["Fire Bolt", "Magic Missile", "Mage Armor", "Shield", "Misty Step"];
const BOOK = ["Magic Missile", "Mage Armor", "Shield", "Misty Step", "Detect Magic", "Identify", "Sleep", "Fireball"];

/** Sam is a level 5 Wizard with a spellbook, in a world played the Full way. */
async function wizardOfFive(request: APIRequestContext, worldId: string, sam: number): Promise<void> {
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
      data: {
        scores: SCORES,
        proficiency: 3,
        vitals: { hpMax: 30, ac: 12, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 5, die: 6 } },
        attacks: [{ name: "Quarterstaff", reach: "melee", span: "reach 5 ft.", bonus: 3, damage: [{ count: 1, sides: 6, plus: 0, kind: "Bludgeoning" }], rider: "" }],
        casting: { ability: "int", level: 5, slots: [4, 3, 2], spells: PREPARED.map((name) => ({ name })), spellbook: BOOK },
        character: { cls: "class:wizard", level: 5, background: null, species: null, choices: { method: "own", scores: SCORES } },
      },
    }),
  );
}

test("a Wizard chooses their spellbook in the steps, prepares from it, and casts a Ritual straight from the book", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const sam = await samOf(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const start = sheet.locator("[data-sheet-from-class]");
  await field(start, "Class").selectOption({ label: "Wizard" });
  await field(start, "Level").fill("1");
  await field(start, "Background").selectOption({ label: "Sage" });
  await field(start, "Species").selectOption({ label: "Elf" });
  await start.getByRole("button", { name: "Make the choices step by step" }).click();
  const maker = sheet.locator("[data-maker]");

  // The book first: six level 1 spells, and the six the rule book recommends are named.
  const hint = maker.locator("[data-maker-spellbook]");
  const prepared = maker.locator("[data-maker-prepared]");
  await expect(hint).toContainText("0 of 6 chosen.");
  await expect(hint).toContainText("The rule book recommends Detect Magic, Feather Fall, Mage Armor, Magic Missile, Sleep and Thunderwave to start with.");
  await expect(prepared).toHaveText("0 of 4 chosen, of level 1, from the spellbook. Choose the spellbook first: its spells are offered here.");
  await expect(maker.locator("[data-maker-open]")).toContainText("Spellbook: 6 more spells of level 1.");
  await expect(maker.locator("[data-maker-open]")).toContainText("Spells: 4 more spells of level 1 from the spellbook.");
  for (const name of SIX) await maker.locator(`[data-maker-book="${name}"]`).check();
  await expect(hint).toContainText("6 of 6 chosen.");
  // The book is full: a seventh cannot be ticked.
  await expect(maker.locator('[data-maker-book="Shield"]')).toBeDisabled();

  // Only the book's spells are offered to prepare.
  const offered = maker.getByRole("group", { name: "Prepared spells" });
  await expect(offered.locator("[data-maker-spell]")).toHaveCount(6);
  await expect(offered.locator('[data-maker-spell="Shield"]')).toHaveCount(0);
  for (const name of ["Mage Armor", "Magic Missile", "Sleep", "Thunderwave"]) await offered.locator(`[data-maker-spell="${name}"]`).check();
  await expect(prepared).toHaveText("4 of 4 chosen, of level 1, from the spellbook.");
  // A spell taken out of the book is no longer prepared.
  await maker.locator('[data-maker-book="Sleep"]').uncheck();
  await expect(prepared).toHaveText("3 of 4 chosen, of level 1, from the spellbook.");
  await expect(offered.locator('[data-maker-spell="Sleep"]')).toHaveCount(0);
  await maker.locator('[data-maker-book="Sleep"]').check();
  await offered.locator('[data-maker-spell="Sleep"]').check();
  for (const name of ["Light", "Mage Hand", "Ray of Frost"]) await maker.locator(`[data-maker-spell="${name}"]`).check();
  await expect(maker.locator('[data-maker-step="result"]')).not.toContainText("Spellbook:");
  await expect(maker.locator('[data-maker-step="result"]')).not.toContainText("Spells:");

  // Onto the sheet and saved: the book is kept beside the prepared spells.
  await maker.locator("[data-maker-take]").click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  let saved = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
  // The book is kept in the order its spells went in: Sleep was taken out and put back, and stands last.
  const kept = [...SIX.filter((name) => name !== "Sleep"), "Sleep"];
  expect(saved.casting!.spellbook).toEqual(kept);
  expect(saved.casting!.spells.map((s) => s.name)).toEqual(["Light", "Mage Hand", "Ray of Frost", "Mage Armor", "Magic Missile", "Sleep", "Thunderwave"]);

  // The sheet shows the book, and says which of its spells are prepared.
  const again = await openSheet(page, worldId, "Sam Calloway");
  const group = again.locator("[data-sheet-spellbook]");
  await expect(group.locator("[data-book-spell]")).toHaveCount(6);
  await expect(group.locator('[data-book-spell="Detect Magic"]')).toContainText("Level 1. In the book, not prepared.");
  await expect(group.locator('[data-book-spell="Sleep"]')).toContainText("Level 1. Prepared.");
  // A spell copied into the book in the story is added by hand.
  await group.getByLabel("A spell to add to the spellbook").selectOption("Identify");
  await group.locator("[data-book-add]").click();
  await expect(group.locator('[data-book-spell="Identify"]')).toContainText("Level 1. In the book, not prepared.");
  // The sheet's own spell list holds to the book: a spell that is not in it cannot be added to cast with a spell slot.
  await again.locator("[data-spell-choose]").click();
  const chooser = page.locator("[data-spell-chooser]");
  await expect(chooser.locator("[data-spell-reach]")).toContainText("This sheet keeps a spellbook: a spell cast with a spell slot is prepared from the book");
  await expect(chooser.locator('[data-spell-row="Shield"] [data-spell-outside]')).toHaveText("Not in their spellbook");
  await expect(chooser.locator('[data-spell-add="Shield"]')).toHaveCount(0);
  await expect(chooser.locator('[data-spell-add="Detect Magic"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Done" }).click();
  await again.getByRole("button", { name: "Save" }).click();
  await expect(again).toBeHidden();
  saved = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
  expect(saved.casting!.spellbook).toEqual([...kept, "Identify"]);

  // In the story: the two Rituals of the book that are not prepared are there to cast, as Rituals and no other way.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const cast = page.getByRole("form", { name: "Cast" });
  const which = cast.getByRole("group", { name: "Which spell" }).locator("button");
  await expect(which.filter({ hasText: "Detect Magic" })).toHaveText("Detect MagicRitual");
  await expect(which.filter({ hasText: "Identify" })).toHaveText("IdentifyRitual");
  // Feather Fall is in the book, not prepared, and no Ritual: it is not offered.
  await expect(which.filter({ hasText: "Feather Fall" })).toHaveCount(0);
  await choose(cast, "Which spell", "Detect Magic");
  await expect(cast.locator("[data-cast-ritual]")).toBeChecked();
  await expect(cast.locator("[data-cast-ritual]")).toBeDisabled();
  await expect(cast.locator("[data-cast-pay]")).toHaveText("Cast as a Ritual: it takes 10 minutes longer and costs no spell slot. It is read from the spellbook, and needs no preparing: Ritual Adept.");
  await cast.getByRole("button", { name: "Cast it" }).click();
  await expect(bookLines(page).last()).toContainText("Spell. Sam Calloway casts Detect Magic, as a ritual.");
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await expect(cast.locator("[data-cast-slots]")).toContainText("Spell slots left: 2 of 2 at level 1.");
});

test("Memorize Spell waits for a Short Rest, swaps one prepared spell for another of the book, and changes the sheet", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const sam = await samOf(request, worldId);
  await wizardOfFive(request, worldId, sam);
  // The story's page was open before the sheet was changed: it is read afresh.
  await page.reload();
  await finished(page);
  expect(page.url()).toContain(`/story/${storyId}`);

  // Before any rest there is nothing to study, and the card says when there will be.
  await page.getByRole("button", { name: "Features", exact: true }).click();
  let uses = page.getByRole("group", { name: "Class features" });
  await expect(uses.locator('[data-counted="memorize-spell"] b')).toHaveText(/^0 of 1/);
  await expect(uses.locator('[data-action="memorize-spell"]')).toHaveAttribute("data-blocked", "");
  await expect(uses.locator('[data-action="memorize-spell"] .use-name')).toContainText("No use of Memorize Spell left. It is there again when a Short Rest ends, until it is used or a Long Rest ends.");

  await closeOver(page);
  await page.getByRole("button", { name: "Rest", exact: true }).click();
  const rest = page.getByRole("form", { name: "Rest" });
  await rest.getByRole("button", { name: "Take a Short Rest" }).click();
  await expect(bookLines(page).last()).toHaveAttribute("data-rest", "short");

  await page.getByRole("button", { name: "Features", exact: true }).click();
  uses = page.getByRole("group", { name: "Class features" });
  await expect(uses.locator('[data-counted="memorize-spell"] b')).toHaveText(/^1 of 1/);
  await uses.locator('[data-action="memorize-spell"] .use-name').click();
  await expect(uses.locator("[data-use-says]")).toContainText("As a Short Rest ends: they study their spellbook, and one spell of level 1 or higher they have prepared is swapped for another spell of the book.");
  // The prepared spells of level 1 or higher go, never a cantrip; the book's spells that are not prepared come in.
  await expect(uses.locator("[data-use-choice] option")).toHaveText(["Magic Missile (level 1)", "Mage Armor (level 1)", "Shield (level 1)", "Misty Step (level 2)"]);
  await expect(uses.locator("[data-use-other] option")).toHaveText(["Detect Magic (level 1)", "Identify (level 1)", "Sleep (level 1)", "Fireball (level 3)"]);
  await uses.locator("[data-use-choice]").selectOption("Shield");
  await uses.locator("[data-use-other]").selectOption("Fireball");
  await uses.locator("[data-use-go]").click();
  await expect(bookLines(page).last()).toContainText("Class feature. As the rest ends Sam Calloway studies their spellbook, and has Fireball ready in place of Shield.");
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await expect(uses.locator('[data-counted="memorize-spell"] b')).toHaveText(/^0 of 1/);
  await expect(uses.locator('[data-action="memorize-spell"]')).toHaveAttribute("data-blocked", "");
  await closeOver(page);

  // The sheet that is kept is changed, and the Cast panel goes by it.
  const saved = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
  expect(saved.casting!.spells.map((s) => s.name)).toEqual(["Fire Bolt", "Magic Missile", "Mage Armor", "Fireball", "Misty Step"]);
  expect(saved.casting!.spellbook).toEqual(BOOK);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const which = page.getByRole("form", { name: "Cast" }).getByRole("group", { name: "Which spell" }).locator("button");
  await expect(which.filter({ hasText: "Fireball" })).toHaveText("Fireball");
  await expect(which.filter({ hasText: "Shield" })).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  /** How far a part runs past the side of the screen, and whatever in it does. */
  const measure = (part: Locator) =>
    part.evaluate((el) => {
      const side = document.documentElement.clientWidth;
      const over: string[] = [];
      for (const one of Array.from(el.querySelectorAll<HTMLElement>("label, summary, button, select, li"))) {
        const box = one.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        if (box.left < -1 || box.right > side + 1) over.push(`${(one.textContent ?? "").trim().slice(0, 40)}: ${Math.round(box.left)} to ${Math.round(box.right)}`);
      }
      return { over, wide: document.documentElement.scrollWidth - side };
    });

  test("the spellbook on the sheet and Memorize Spell's two choices fit the screen", async ({ page, request }) => {
    const { worldId, storyId } = await openStory(page, request);
    const sam = await samOf(request, worldId);
    await wizardOfFive(request, worldId, sam);
    // A Long Rest first: the spells a Wizard has prepared change after one, and a spell that leaves the book is no longer prepared.
    await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/book/rest`, { data: { kind: "long", people: [{ personId: sam }] } }));
    await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/book/rest`, { data: { kind: "short", people: [{ personId: sam }] } }));

    const sheet = await openSheet(page, worldId, "Sam Calloway");
    const group = sheet.locator("[data-sheet-spellbook]");
    await group.scrollIntoViewIfNeeded();
    await expect(group.locator("[data-book-spell]")).toHaveCount(8);
    await expect(group.locator('[data-book-spell="Fireball"]')).toContainText("Level 3. In the book, not prepared.");
    const onSheet = await measure(group);
    expect(onSheet.over).toEqual([]);
    expect(onSheet.wide).toBeLessThanOrEqual(0);
    // Preparing a spell of the book from the sheet, and taking one out of the book: what leaves it is no longer prepared.
    await group.getByRole("button", { name: "Prepare Sleep" }).click();
    await expect(group.locator('[data-book-spell="Sleep"]')).toContainText("Level 1. Prepared.");
    await group.getByRole("button", { name: "Take Shield out of the spellbook" }).click();
    await expect(group.locator('[data-book-spell="Shield"]')).toHaveCount(0);
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(sheet).toBeHidden();
    const saved = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
    expect(saved.casting!.spellbook).toEqual(BOOK.filter((name) => name !== "Shield"));
    expect(saved.casting!.spells.map((s) => s.name)).toEqual(["Fire Bolt", "Magic Missile", "Mage Armor", "Misty Step", "Sleep"]);

    await page.goto(`/#/world/${worldId}/story/${storyId}`);
    await finished(page);
    await page.getByRole("button", { name: "Features", exact: true }).click();
    const uses = page.getByRole("group", { name: "Class features" });
    await uses.locator('[data-action="memorize-spell"] .use-name').click();
    await expect(uses.locator("[data-use-other] option")).toHaveText(["Detect Magic (level 1)", "Identify (level 1)", "Fireball (level 3)"]);
    const panel = await measure(uses);
    expect(panel.over).toEqual([]);
    expect(panel.wide).toBeLessThanOrEqual(0);
  });
});
