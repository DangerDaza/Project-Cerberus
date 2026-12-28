import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView, Sheet } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { json, openSheet, openStory } from "./helpers.ts";

// A Warlock's pacts are questions of the sheet: Pact of the Blade asks for the pact weapon and the damage it deals and
// writes its attack with Charisma, Pact of the Tome asks for the cantrips and rituals of the Book of Shadows. The
// weapon changes at any time; the book's spells only once a Short or a Long Rest is finished.

const SCORES = { str: 10, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };
const vitals = { hpMax: 24, ac: 12, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true };
const OWN = ["Eldritch Blast", "Chill Touch", "Hex", "Hold Person"];
const PACTS = ["pact-of-the-blade", "pact-of-the-tome", "eldritch-mind"];

const warlock = (picks: Record<string, string[]>, spells: string[] = OWN, more: Record<string, unknown> = {}) => ({
  scores: SCORES,
  proficiency: 2,
  vitals,
  casting: { ability: "cha", level: 3, slots: [], pact: { count: 2, level: 2 }, spells: spells.map((name) => ({ name })) },
  character: { cls: "class:warlock", level: 3, background: null, species: null, choices: { method: "own", scores: SCORES, subclass: false, picks, cantrips: ["Eldritch Blast", "Chill Touch"], spells: ["Hex", "Hold Person"] } },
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
const kept = async (request: APIRequestContext, worldId: string, sam: number): Promise<Sheet> => (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
const spellsOf = (sheet: Sheet): string[] => (sheet.casting?.spells ?? []).map((s) => s.name);

/** The sheet with "Choices of the class" open. */
async function between(page: Page, worldId: string): Promise<{ sheet: Locator; fold: Locator }> {
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const fold = sheet.locator("[data-sheet-choices]");
  await fold.locator("> summary").click();
  await expect(fold.locator("[data-choices-says]")).toBeVisible();
  return { sheet, fold };
}
const tick = (ask: Locator, id: string): Locator => ask.locator(`[data-pick-option="${id}"] input`);
/** A question's options, opened when the question is answered and so folded. */
async function open(ask: Locator): Promise<void> {
  const fold = ask.locator("[data-pick-fold]");
  if ((await fold.count()) > 0 && !(await fold.evaluate((el) => (el as HTMLDetailsElement).open))) await fold.locator("> summary").click();
}

test("the sheet asks for a Warlock's pact weapon and Book of Shadows, and writes what they give", async ({ page, request }) => {
  const { worldId, storyId, sam } = await begin(page, request, warlock({ invocations: PACTS }));
  const { sheet, fold } = await between(page, worldId);
  await expect(fold.locator("[data-choices-sum]")).toHaveText("Eldritch Invocations, Pact of the Blade, Pact of the Tome");
  await expect(fold.locator("[data-choices-says]")).toContainText("Still to choose: Pact of the Blade: 1 more to choose. Pact of the Blade: 1 more to choose. Pact of the Tome: 3 more to choose. Pact of the Tome: 2 more to choose.");

  // The pact weapon: any Melee weapon, a Martial one too, and no Ranged one.
  const weapon = fold.locator('[data-pick="pact-weapon"]');
  await expect(weapon.locator("[data-pick-count]")).toContainText("A Bonus Action conjures another, so it can be changed at any time. 0 of 1 chosen.");
  await expect(weapon.locator('[data-pick-option="weapon:longbow"]')).toHaveCount(0);
  await tick(weapon, "weapon:longsword").check();
  const damage = fold.locator('[data-pick="pact-damage"]');
  await expect(damage.locator("[data-pick-option]")).toHaveText([/^The weapon's own/, /^Necrotic/, /^Psychic/, /^Radiant/]);
  await tick(damage, "radiant").check();

  // The Book of Shadows: three cantrips of any class's list, and two level 1 rituals.
  const cantrips = fold.locator('[data-pick="tome-cantrips"]');
  for (const id of ["spell:guidance", "spell:fire-bolt", "spell:light"]) await tick(cantrips, id).check();
  await expect(cantrips.locator("[data-pick-count]")).toContainText("3 of 3 chosen: Fire Bolt, Guidance, Light.");
  const rituals = fold.locator('[data-pick="tome-rituals"]');
  await expect(rituals.locator('[data-pick-option="spell:hex"]')).toHaveCount(0);
  for (const id of ["spell:identify", "spell:detect-magic"]) await tick(rituals, id).check();
  await expect(fold.locator("[data-choices-says]")).not.toContainText("Still to choose");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();

  // Saved: the weapon's attack with Proficiency Bonus 2 and Charisma +3, in Radiant damage, and the book's spells.
  const first = await kept(request, worldId, sam);
  expect(first.attacks).toEqual([
    { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Radiant" }], rider: "Versatile (1d10). In two hands it deals 1d10. Pact weapon, made with their Charisma, dealing Radiant damage." },
  ]);
  expect(spellsOf(first)).toEqual(expect.arrayContaining([...OWN, "Guidance", "Fire Bolt", "Light", "Identify", "Detect Magic"]));
  expect(spellsOf(first)).toHaveLength(9);

  // Between rests the book stays as saved, and the weapon changes freely.
  const again = await between(page, worldId);
  const held = again.fold.locator('[data-pick="tome-cantrips"]');
  await expect(held.locator("[data-pick-hold]")).toHaveText("These stay as saved until they finish a Short or a Long Rest.");
  await open(held);
  await expect(tick(held, "spell:fire-bolt")).toBeDisabled();
  await expect(tick(held, "spell:mending")).toBeDisabled();
  const blade = again.fold.locator('[data-pick="pact-weapon"]');
  await expect(blade.locator("[data-pick-hold]")).toHaveCount(0);
  await open(blade);
  await tick(blade, "weapon:greataxe").check();
  await expect(tick(blade, "weapon:longsword")).not.toBeChecked();
  await again.sheet.getByRole("button", { name: "Save" }).click();
  await expect(again.sheet).toBeHidden();
  const second = await kept(request, worldId, sam);
  expect((second.attacks ?? []).map((a) => [a.name, a.bonus, a.damage[0]!.kind])).toEqual([["Greataxe", 5, "Radiant"]]);

  // Whatever a page sends, the server holds the book until a rest ends.
  const others = { ...second.character!.choices!.picks, "tome-cantrips": ["spell:guidance", "spell:mending", "spell:light"] };
  const refused = await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: { ...second, character: { ...second.character, choices: { ...second.character!.choices, picks: others } } } });
  expect(refused.status()).toBe(409);
  expect(((await refused.json()) as { error: string }).error).toBe(
    "Pact of the Tome is chosen again when they finish a Short or a Long Rest, and they have finished none since it was last chosen. Fire Bolt stays until then.",
  );

  // A Short Rest ends, and a new book appears: every spell of it can be chosen again.
  await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/book/rest`, { data: { kind: "short", people: [{ personId: sam }] } }));
  await page.reload();
  const rested = await between(page, worldId);
  const free = rested.fold.locator('[data-pick="tome-cantrips"]');
  await expect(free.locator("[data-pick-hold]")).toHaveText("They have finished a rest: these can be chosen again.");
  await open(free);
  await tick(free, "spell:fire-bolt").uncheck();
  await tick(free, "spell:mending").check();
  const pages = rested.fold.locator('[data-pick="tome-rituals"]');
  await open(pages);
  await tick(pages, "spell:identify").uncheck();
  await tick(pages, "spell:alarm").check();
  await rested.sheet.getByRole("button", { name: "Save" }).click();
  await expect(rested.sheet).toBeHidden();
  const third = await kept(request, worldId, sam);
  expect(spellsOf(third)).toEqual(expect.arrayContaining([...OWN, "Guidance", "Mending", "Light", "Alarm", "Detect Magic"]));
  expect(spellsOf(third)).not.toContain("Fire Bolt");
  expect(spellsOf(third)).not.toContain("Identify");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a Warlock's pacts fit the screen", async ({ page, request }) => {
    const { worldId } = await begin(page, request, warlock({ invocations: PACTS, "pact-weapon": ["weapon:longsword"], "tome-cantrips": ["spell:guidance"] }, [...OWN, "Guidance"]));
    const { fold } = await between(page, worldId);
    const rituals = fold.locator('[data-pick="tome-rituals"]');
    await rituals.scrollIntoViewIfNeeded();
    await expect(rituals.locator('[data-pick-option="spell:identify"]')).toBeVisible();
    const over = await fold.evaluate((el) => {
      const side = document.documentElement.clientWidth;
      const out: string[] = [];
      for (const one of Array.from(el.querySelectorAll<HTMLElement>("label, span, button, li, summary, p"))) {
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
