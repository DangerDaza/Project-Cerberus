import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { choose, closeOver, composer, ensureConnected, finished, json, newStreet, offMap } from "./helpers.ts";

// The rule book: a Sorcerer's Metamagic, asked for with the casting (docs/rulebook.md R74). On the Cast form of the
// story's page each option is a tick, with whom Careful Spell keeps safe and the damage type Transmuted Spell makes
// it; Seeking Spell is offered when a spell's attack roll misses. On the fight's own screen Quickened Spell is a
// press, and the turn is held to what it leaves.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });

const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 2, damage: [{ count: 1, sides: 8, plus: 0, kind: "Slashing" }], rider: "" };

interface At {
  worldId: string;
  storyId: number;
  id: (name: string) => number;
}

/** A story with Sarah and Walter Brask in its scene, played the Full way. Sam is a Sorcerer of level 5 with Charisma 16: five Sorcery Points. */
async function ready(page: Page, request: APIRequestContext, spells: string[], metamagic: string[]): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam gets home from a late shift." },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16 };
  await json(
    await request.put(`/api/worlds/${world.id}/people/${id("Sam Calloway")}/sheet`, {
      data: {
        scores,
        proficiency: 3,
        vitals: { ...vitals, hpMax: 60, ac: 18, initiative: 9 },
        attacks: [{ ...longsword, bonus: 3 }],
        casting: { ability: "cha", level: 5, slots: [4, 3, 2], spells: spells.map((name) => ({ name })) },
        character: { cls: "class:sorcerer", level: 5, background: null, species: null, choices: { method: "own", scores, picks: { metamagic } } },
      },
    }),
  );
  // Walter Brask is hard to hit: a Fire Bolt at him misses on the server's 12.
  await json(await request.put(`/api/worlds/${world.id}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...vitals, hpMax: 80, ac: 13, initiative: 8 }, attacks: [longsword] } }));
  await json(await request.put(`/api/worlds/${world.id}/people/${id("Walter Brask")}/sheet`, { data: { vitals: { ...vitals, hpMax: 80, ac: 19, initiative: 8 }, attacks: [longsword] } }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  return { worldId: world.id, storyId, id };
}

test("each Metamagic option is a tick on Cast: Careful Spell keeps someone safe, Transmuted Spell changes the damage, Twinned Spell reaches one more, and Seeking Spell is offered at a miss", async ({ page, request }) => {
  await ready(page, request, ["Fire Bolt", "Burning Hands", "Hold Person"], ["careful-spell", "transmuted-spell", "twinned-spell", "seeking-spell"]);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  const option = (id: string) => form.locator(`[data-metamagic-option="${id}"]`);
  const cost = form.locator("[data-metamagic-cost]");
  const left = form.locator("[data-metamagic-left]");
  const cast = form.getByRole("button", { name: "Cast it" });
  const line = () => page.locator("[data-cast]").last();

  await choose(form, "Which spell", "Burning Hands");
  await expect(left).toContainText("5 Sorcery Points left. One option to a spell, with Empowered Spell besides.");
  // Only the options chosen on the sheet, and Seeking Spell is no tick: it comes at a miss.
  await expect(form.locator("[data-metamagic-option]")).toHaveCount(3);
  await expect(form.getByRole("group", { name: "Metamagic" })).toContainText("Seeking Spell is offered when a spell's attack roll misses.");
  // No higher spell slot gives Burning Hands one creature more.
  await expect(option("twinned-spell")).toBeDisabled();
  const whom = form.getByRole("group", { name: "Cast at" });
  await whom.getByLabel("Sarah").check();
  await whom.getByLabel("Walter Brask").check();

  // Careful Spell: who is kept safe has to be said.
  await option("careful-spell").check();
  await expect(cost).toHaveText("Tick whom Careful Spell keeps safe.");
  await expect(cast).toBeDisabled();
  await form.getByRole("group", { name: "Kept safe by Careful Spell" }).getByLabel("Sarah").check();
  await expect(cost).toHaveText("It costs 1 Sorcery Point.");
  // Two options are one too many.
  await option("transmuted-spell").check();
  await expect(cost).toHaveText("One Metamagic option is the most one spell takes, with Empowered Spell besides.");
  await expect(cast).toBeDisabled();
  await option("transmuted-spell").uncheck();
  await cast.click();
  // Sarah succeeds without a roll and takes nothing; Walter Brask fails on a 12 against DC 14: 3d6, a 3 on each.
  await expect(line().locator("[data-metamagic-done]")).toHaveText("Careful Spell, for 1 Sorcery Point.");
  await expect(line()).toContainText("Sarah: saves.");
  await expect(line()).toContainText("Walter Brask: fails the save, 9 Fire damage");
  await line().getByRole("button", { name: "Dice" }).click();
  await expect(line()).toContainText("Careful Spell: Sarah succeeds on the saving throw without a roll, and takes no damage.");

  // The points are spent and the ticks are off again.
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await choose(form, "Which spell", "Burning Hands");
  await whom.getByLabel("Sarah").check();
  await whom.getByLabel("Walter Brask").check();
  await expect(left).toContainText("4 Sorcery Points left.");
  await expect(option("careful-spell")).not.toBeChecked();

  // Transmuted Spell: the type is chosen, and the plan says it.
  await option("transmuted-spell").check();
  await expect(cost).toHaveText("Choose the damage type Transmuted Spell makes it.");
  await expect(form.locator("[data-metamagic-type] option")).toHaveText(["Choose one", "Acid", "Cold", "Lightning", "Poison", "Thunder"]);
  await form.locator("[data-metamagic-type]").selectOption("Cold");
  await expect(form.locator("[data-cast-plan]")).toContainText("3d6 Cold damage");
  await cast.click();
  await expect(line().locator("[data-metamagic-done]")).toHaveText("Transmuted Spell, for 1 Sorcery Point.");
  await expect(line()).toContainText("Sarah: fails the save, 9 Cold damage");

  // Twinned Spell: Hold Person is for one creature with a level 2 spell slot, and for two when twinned.
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await choose(form, "Which spell", "Hold Person");
  await whom.getByLabel("Sarah").check();
  await whom.getByLabel("Walter Brask").check();
  await expect(form.locator("[data-cast-most]")).toHaveText("One creature.");
  await expect(cast).toBeDisabled();
  await option("twinned-spell").check();
  await expect(form.locator("[data-cast-most]")).toHaveText("At most 2 creatures.");
  await cast.click();
  await expect(line().locator("[data-metamagic-done]")).toHaveText("Twinned Spell, for 1 Sorcery Point.");
  await expect(line()).toContainText("Walter Brask: fails the save");
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await expect(left).toContainText("2 Sorcery Points left.");

  // Seeking Spell: a Fire Bolt at Walter Brask misses by 1, and the roll can be made again for a Sorcery Point.
  await choose(form, "Which spell", "Fire Bolt");
  await whom.getByLabel("Walter Brask").check();
  await cast.click();
  await expect(line()).toContainText("Walter Brask: missed");
  const mend = page.locator("[data-mend]");
  await expect(mend).toContainText("Sam Calloway's attack roll missed by 1.");
  await expect(mend.locator('[data-mend-how="seeking-spell"]')).toHaveText("Seeking Spell: roll it again, for 1 Sorcery Point");
  await mend.locator('[data-mend-how="seeking-spell"]').click();
  await expect(line().locator("[data-mended]")).toHaveText("Seeking Spell: Sam Calloway makes the attack roll again, and it misses again.");
  // Mended once, the roll stands.
  await expect(mend).toHaveCount(0);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await expect(left).toContainText("1 Sorcery Point left.");
});

test("Quickened Spell is a press on the fight's screen: the spell takes the Bonus Action, and no other spell of level 1 or higher is cast that turn", async ({ page, request }) => {
  await ready(page, request, ["Fire Bolt", "Burning Hands", "Magic Missile"], ["quickened-spell", "careful-spell"]);
  await composer(page).fill("I step into the yard. This comes to blows: against Bandit x2; beside Sarah; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await offMap(page);
  await expect(turn(page)).toHaveText("Your turn");
  const quick = screen(page).locator('[data-cast-metamagic="quickened-spell"]');

  // The action goes on a cantrip.
  await button(page, "Cast").click();
  await expect(quick).toContainText("2 Sorcery Points of 5");
  // Careful Spell asks who is kept safe: that is on the whole form.
  await expect(screen(page).locator('[data-cast-metamagic="careful-spell"]')).toHaveCount(0);
  await expect(screen(page).locator("[data-cast-metamagic-more]")).toHaveText("Careful Spell");
  await spell(page, "Fire Bolt").click();
  await card(page, "Bandit").click();
  await expect(screen(page).locator("[data-cast]").last()).toContainText("Fire Bolt");

  // With the action gone, Burning Hands has no room in the turn until it is quickened.
  await button(page, "Cast").click();
  await expect(spell(page, "Burning Hands")).toBeDisabled();
  await expect(quick).toHaveAttribute("aria-pressed", "false");
  await quick.click();
  await expect(quick).toHaveAttribute("aria-pressed", "true");
  await expect(spell(page, "Burning Hands")).toBeEnabled();
  await spell(page, "Burning Hands").click();
  await card(page, "Bandit").click();
  await button(page, "Cast Burning Hands").click();
  const burn = screen(page).locator("[data-cast]").last();
  await expect(burn).toContainText("Burning Hands");
  await expect(burn.locator("[data-metamagic-done]")).toHaveText("Quickened Spell, for 2 Sorcery Points.");
  await burn.getByRole("button", { name: "Dice" }).click();
  await expect(burn).toContainText("Quickened Spell: cast as a Bonus Action.");

  // The Bonus Action is gone, and so is every spell of level 1 or higher for this turn.
  await button(page, "Cast").click();
  await expect(spell(page, "Magic Missile")).toBeDisabled();
  await expect(spell(page, "Magic Missile")).toHaveAttribute("title", "They quickened a spell this turn: no spell of level 1 or higher after that.");
  await expect(quick).toContainText("2 Sorcery Points of 3");
  // A new turn begins with nothing pressed.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn");
  await button(page, "End turn").click();
  await expect(card(page, "Sam Calloway")).toHaveAttribute("data-turn", "true", { timeout: 20_000 });
  await button(page, "Cast").click();
  await expect(quick).toHaveAttribute("aria-pressed", "false");
  await expect(spell(page, "Magic Missile")).toBeEnabled();
});
