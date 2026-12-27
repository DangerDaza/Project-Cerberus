import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { choose, finished, json, openStory } from "./helpers.ts";

// The rule book: classes at levels 6 to 20. A tick on an attack that deals a
// damage type of the player's choosing, an Evoker's Overchannel on the Cast
// panel with what it costs the caster, a feature used at 0 Hit Points, and
// the choices the later levels add to the steps.
//
// The test server's d20 always comes up 12 and every other die 3.

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

const bookLines = (page: Page) => page.locator(".book-line");

async function people(request: APIRequestContext, worldId: string): Promise<(name: string) => number> {
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  return (name) => world.people.find((p) => p.name === name)!.id;
}

const SCORES = { str: 16, dex: 12, con: 14, int: 16, wis: 14, cha: 10 };
const vitals = (hpMax: number, ac = 13) => ({ hpMax, ac, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true });
const mace = { name: "Mace", reach: "melee", span: "reach 5 ft.", bonus: 6, damage: [{ count: 1, sides: 6, plus: 3, kind: "Bludgeoning" }], rider: "" };

/** Sam Calloway as a class and a level, with the class's choices as the steps would have kept them. */
async function become(request: APIRequestContext, worldId: string, personId: number, cls: string, level: number, more: Record<string, unknown>, choices: Record<string, unknown>): Promise<void> {
  await json(
    await request.put(`/api/worlds/${worldId}/people/${personId}/sheet`, {
      data: {
        scores: SCORES,
        proficiency: 2 + Math.floor((level - 1) / 4),
        vitals: vitals(60, 15),
        attacks: [mace],
        character: { cls: `class:${cls}`, level, background: null, species: null, choices: { method: "own", scores: SCORES, ...choices } },
        ...more,
      },
    }),
  );
}

const hpOf = async (request: APIRequestContext, worldId: string, storyId: number, name: string): Promise<number> =>
  (await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`))).rulebook!.standing!.find((x) => x.name === name)!.standing.hp;

test("a Cleric's Divine Strike is a tick on the attack, with the damage type theirs to choose", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await become(request, worldId, id("Sam Calloway"), "cleric", 7, {}, { picks: { "blessed-strikes": ["divine-strike"] } });
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: vitals(60) } }));
  await page.reload();
  await finished(page);

  await page.getByRole("button", { name: "Attack", exact: true }).click();
  const attack = page.getByRole("form", { name: "Attack" });
  const extras = attack.locator("[data-attack-extras]");
  await expect(extras.locator("[data-attack-extra]")).toHaveCount(1);
  await expect(extras).toContainText("Once a turn, a hit with a weapon deals 1d8 more Radiant or Necrotic damage.");
  const kind = extras.locator('[data-attack-extra-kind="divine-strike"]');
  await expect(kind.locator("option")).toHaveText(["Radiant", "Necrotic"]);
  // Choosing the type does not tick it.
  await kind.selectOption("Necrotic");
  await expect(extras.locator('[data-attack-extra="divine-strike"]')).not.toBeChecked();
  await extras.locator('[data-attack-extra="divine-strike"]').check();
  await expect(attack.locator("[data-attack-plan]")).toContainText("Divine Strike: 1d8 Necrotic damage more.");
  await attack.getByRole("button", { name: "Roll the attack" }).click();
  const blow = bookLines(page).last();
  await expect(blow).toHaveAttribute("data-attack", "hit");
  // 1d6 (a 3) + 3 Bludgeoning, and 1d8 (a 3) Necrotic.
  await expect(blow).toContainText("Divine Strike: 1d8 Necrotic damage more.");
  await expect(blow.locator(".book-numbers")).toContainText("9 damage. 51 of 60 Hit Points.");
  expect(await hpOf(request, worldId, storyId, "Sarah")).toBe(51);
  // Once a turn: the tick is off again the next time the screen opens.
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  await expect(extras.locator('[data-attack-extra="divine-strike"]')).not.toBeChecked();
});

test("an Evoker's Overchannel is a tick on the spell: the most it can deal, and from the second time it hurts them", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const casting = { ability: "int", level: 14, slots: [4, 3, 3, 3, 2, 1, 1], spells: ["Fire Bolt", "Fireball", "Mage Armor"].map((name) => ({ name })) };
  await become(request, worldId, id("Sam Calloway"), "wizard", 14, { casting }, { subclass: true });
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: vitals(200) } }));
  await page.reload();
  await finished(page);

  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  const over = form.locator("[data-cast-overchannel]");
  // A cantrip is cast with no spell slot, and a spell that rolls no damage has nothing to raise: no tick for either.
  await choose(form, "Which spell", "Fire Bolt");
  await expect(over).toHaveCount(0);
  await choose(form, "Which spell", "Mage Armor");
  await expect(over).toHaveCount(0);
  await choose(form, "Which spell", "Fireball");
  await expect(over).not.toBeChecked();
  await expect(form).toContainText("Every damage die counts as its highest number. The first time since a Long Rest costs them nothing.");
  // A slot above level 5 takes the tick away.
  await field(form, "Spell slot").selectOption("6");
  await expect(over).toHaveCount(0);
  await field(form, "Spell slot").selectOption("3");
  await over.check();
  await form.getByRole("group", { name: "Cast at" }).getByLabel("Sarah").check();
  await form.getByRole("button", { name: "Cast it" }).click();

  // 8d6 at their highest, and Intelligence 3 once for an Evoker's Empowered Evocation. The saving throw fails.
  const first = bookLines(page).last();
  await expect(first).toHaveAttribute("data-cast", "slot");
  await expect(first.locator(".book-numbers")).toContainText("8d6 + 3 Fire: 6 + 6 + 6 + 6 + 6 + 6 + 6 + 6 + 3 = 51.");
  await expect(first).toContainText("Overchannel: every damage die counts as its highest number.");
  await expect(first).toContainText("Overchannel costs them nothing the first time.");
  expect(await hpOf(request, worldId, storyId, "Sarah")).toBe(149);
  expect(await hpOf(request, worldId, storyId, "Sam Calloway")).toBe(60);

  // The tick is off again, and now says what it will cost.
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await choose(form, "Which spell", "Fireball");
  await form.getByRole("group", { name: "Cast at" }).getByLabel("Sarah").check();
  await expect(over).not.toBeChecked();
  await expect(form).toContainText("Used once since a Long Rest: it costs them 2d12 Necrotic damage for each level of the slot.");
  await over.check();
  await form.getByRole("button", { name: "Cast it" }).click();
  const second = bookLines(page).last();
  // 2d12 for each of the slot's three levels, a 3 each.
  await expect(second).toContainText("The spell is more than Sam Calloway can channel unharmed.");
  await expect(second).toContainText("Overchannel, used 2 times since a Long Rest: 2d12 Necrotic damage for each level of the slot, 6d12 (3, 3, 3, 3, 3, 3) = 18.");
  await expect(second.locator(".book-numbers")).toContainText("42 of 60 Hit Points.");
  expect(await hpOf(request, worldId, storyId, "Sam Calloway")).toBe(42);

  // Undo takes the casting back whole: the damage on both, the slot and the count of Overchannel.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(bookLines(page)).toHaveCount(1);
  expect(await hpOf(request, worldId, storyId, "Sam Calloway")).toBe(60);
  expect(await hpOf(request, worldId, storyId, "Sarah")).toBe(149);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await choose(form, "Which spell", "Fireball");
  await expect(form).toContainText("Used once since a Long Rest");
});

test("a Barbarian at 0 Hit Points still has Relentless Rage under Features, and it gets them up", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await become(request, worldId, id("Sam Calloway"), "barbarian", 11, {}, {});
  await page.reload();
  await finished(page);

  await page.getByRole("button", { name: "Features", exact: true }).click();
  const uses = page.getByRole("group", { name: "Class features" });
  await expect(uses.locator(".use-title")).toContainText("Sam Calloway, Level 11 Barbarian");
  // What grows with each use is counted by the app, and is not a line among what is left.
  await expect(uses.locator("[data-counted]")).toHaveCount(1);
  // On their feet, it says why it cannot be used.
  await expect(uses.locator('[data-action="relentless-rage"]')).toContainText("They were not raging when they went down.");
  await uses.locator('[data-action="rage"] .use-name').click();
  await uses.locator("[data-use-go]").click();
  await expect(uses).toHaveCount(0);
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await expect(uses.locator("[data-use-on]")).toHaveText("On now: Rage.");
  await expect(uses.locator('[data-action="relentless-rage"]')).toContainText("They are not at 0 Hit Points.");
  // Brought to 0 while raging.
  await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/book/hp`, { data: { action: "damage", personId: id("Sam Calloway"), amount: 60 } }));
  await page.reload();
  await finished(page);
  expect(await hpOf(request, worldId, storyId, "Sam Calloway")).toBe(0);
  await page.getByRole("button", { name: "Features", exact: true }).click();
  const down = page.getByRole("group", { name: "Class features" });
  await down.locator('[data-action="relentless-rage"] .use-name').click();
  await expect(down.locator("[data-use-says]")).toBeVisible();
  await down.locator("[data-use-go]").click();
  // A 12 on the die and Constitution 2 against DC 10: twice their level in Hit Points.
  const up = bookLines(page).last();
  await expect(up).toContainText("Class feature.");
  await expect(up).toContainText("Constitution");
  await expect.poll(() => hpOf(request, worldId, storyId, "Sam Calloway")).toBe(22);
});

test("the steps ask a Wizard of level 20 for their mastered and signature spells, and offer only spells that fit", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await page.goto(`/#/world/${worldId}/people`);
  await page.getByRole("button", { name: /^Sam Calloway/ }).first().click();
  await page.locator("[data-person-class-open]").click();
  const sheet = page.getByRole("dialog", { name: "Sam Calloway's sheet" });
  const start = sheet.locator("[data-sheet-from-class]");
  await field(start, "Class").selectOption({ label: "Wizard" });
  await field(start, "Level").fill("20");
  await field(start, "Background").selectOption({ label: "Sage" });
  await field(start, "Species").selectOption({ label: "Human" });
  await start.getByRole("button", { name: "Make the choices step by step" }).click();
  const maker = sheet.locator("[data-maker]");
  const step = maker.locator('[data-maker-step="class"]');
  // Spell Mastery: one level 1 and one level 2 spell that take an action. Shield is a Reaction, Misty Step a Bonus Action.
  const one = step.locator('[data-pick="mastery-1"]');
  await expect(one).toContainText("One level 1 spell of their spellbook with a casting time of an action.");
  await expect(one.locator('[data-pick-option="spell:magic-missile"]')).toHaveCount(1);
  await expect(one.locator('[data-pick-option="spell:shield"]')).toHaveCount(0);
  await expect(step.locator('[data-pick="mastery-2"] [data-pick-option="spell:misty-step"]')).toHaveCount(0);
  await one.locator('[data-pick-option="spell:magic-missile"] input').check();
  await step.locator('[data-pick="mastery-2"] [data-pick-option="spell:scorching-ray"] input').check();
  // Signature Spells: two of level 3.
  const signature = step.locator('[data-pick="signature"]');
  await expect(signature.locator("[data-pick-count]")).toContainText("0 of 2 chosen.");
  await signature.locator('[data-pick-option="spell:fireball"] input').check();
  await signature.locator('[data-pick-option="spell:fly"] input').check();
  await expect(signature.locator("[data-pick-count]")).toContainText("2 of 2 chosen: Fireball, Fly.");
  // All four are always prepared, and the mastered two are cast without a spell slot.
  const always = maker.locator("[data-maker-always]");
  await expect(always).toContainText("Magic Missile (Spell Mastery");
  await expect(always).toContainText("Scorching Ray (Spell Mastery");
  await expect(always).toContainText("Fireball (Signature Spells");
  await expect(always).toContainText("Fly (Signature Spells");
  // The rule book has all four chosen from the spellbook: until they are in it, the steps say so.
  const result = maker.locator('[data-maker-step="result"]');
  await expect(result).toContainText("Magic Missile, Scorching Ray, Fireball and Fly are chosen for Spell Mastery and Signature Spells and not in the spellbook.");
  for (const [level, name] of [[1, "Magic Missile"], [2, "Scorching Ray"], [3, "Fireball"], [3, "Fly"]] as const) {
    const fold = maker.locator(`[data-maker-book-level="${level}"]`);
    if (!(await fold.evaluate((el) => (el as HTMLDetailsElement).open))) await fold.locator("> summary").click();
    await maker.locator(`[data-maker-book="${name}"]`).check();
  }
  await expect(result).not.toContainText("not in the spellbook");
});

test.describe("on a small touch screen", () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

  test("a tick with a damage type to choose, and the Overchannel tick, fit a phone and a finger", async ({ page, request }) => {
    const { worldId } = await openStory(page, request);
    const id = await people(request, worldId);
    await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
    await become(request, worldId, id("Sam Calloway"), "druid", 15, {}, { picks: { "elemental-fury": ["primal-strike"] } });
    await page.reload();
    await finished(page);

    const measure = (part: Locator) =>
      part.evaluate((el) => {
        const side = document.documentElement.clientWidth;
        const short: string[] = [];
        const over: string[] = [];
        for (const one of Array.from(el.querySelectorAll<HTMLElement>("label, select, button"))) {
          const box = one.getBoundingClientRect();
          if (box.width === 0 && box.height === 0) continue;
          if (one.tagName === "LABEL" && !one.querySelector('input[type="checkbox"], input[type="radio"]')) continue;
          const words = (one.textContent ?? "").trim().slice(0, 40);
          if (box.height < 44) short.push(`${one.tagName} ${words}: ${Math.round(box.height)}`);
          if (box.left < -0.5 || box.right > side + 0.5) over.push(words);
        }
        return { short, over, wide: document.documentElement.scrollWidth - side };
      });

    await page.getByRole("button", { name: "Attack", exact: true }).click();
    const extras = page.getByRole("form", { name: "Attack" }).locator("[data-attack-extras]");
    await expect(extras).toContainText("deals 2d8 more Cold, Fire, Lightning or Thunder damage.");
    await expect(extras.locator('[data-attack-extra-kind="primal-strike"] option')).toHaveText(["Cold", "Fire", "Lightning", "Thunder"]);
    await extras.locator('[data-attack-extra-kind="primal-strike"]').selectOption("Thunder");
    await extras.locator('[data-attack-extra="primal-strike"]').check();
    await expect(page.getByRole("form", { name: "Attack" }).locator("[data-attack-plan]")).toContainText("Primal Strike: 2d8 Thunder damage more.");
    expect(await measure(extras)).toEqual({ short: [], over: [], wide: 0 });

    const casting = { ability: "int", level: 14, slots: [4, 3, 3, 3, 2, 1, 1], spells: [{ name: "Fireball" }] };
    await become(request, worldId, id("Sam Calloway"), "wizard", 14, { casting }, { subclass: true });
    await page.reload();
    await finished(page);
    await page.getByRole("button", { name: "Cast", exact: true }).click();
    const form = page.getByRole("form", { name: "Cast" });
    await choose(form, "Which spell", "Fireball");
    const tick = form.locator("label.check").filter({ has: page.locator("[data-cast-overchannel]") });
    await expect(tick).toContainText("Overchannel");
    const box = await tick.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x + box!.width).toBeLessThanOrEqual(360.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});
