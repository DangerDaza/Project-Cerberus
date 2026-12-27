import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: the spells of the first levels that the app once left as a line by hand (docs/rulebook.md R73).
// A Hex on the fight's own screen, with the ability chosen and the curse moved on when its creature drops; darts
// shared out and a skill chosen on the cast form of the story's page; and True Strike as a tick beside an attack.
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

/** A story with Sarah and Walter Brask in its scene, played the Full way. Sam casts with Charisma 16. */
async function ready(page: Page, request: APIRequestContext, cls: string, level: number, spells: string[]): Promise<At> {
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
        proficiency: level >= 5 ? 3 : 2,
        vitals: { ...vitals, hpMax: 60, ac: 18, initiative: 9 },
        attacks: [{ ...longsword, bonus: level >= 5 ? 3 : 2 }],
        casting: { ability: "cha", level, slots: [4, 3, 2], spells: spells.map((name) => ({ name })) },
        character: { cls: `class:${cls}`, level, background: null, species: null, choices: { method: "own", scores, picks: {} } },
      },
    }),
  );
  for (const name of ["Sarah", "Walter Brask"]) await json(await request.put(`/api/worlds/${world.id}/people/${id(name)}/sheet`, { data: { vitals: { ...vitals, hpMax: 40, ac: 13, initiative: 8 }, attacks: [longsword] } }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  return { worldId: world.id, storyId, id };
}

test("a Hex takes its ability on the fight's screen, adds its damage to a hit by itself, and moves on a later turn than the one its creature dropped in", async ({ page, request }) => {
  const at = await ready(page, request, "warlock", 3, ["Hex", "Eldritch Blast"]);
  await composer(page).fill("I step into the yard. This comes to blows: against Bandit x2; beside Sarah; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");

  // It is for one creature other than its caster, and for an ability: both are asked for before it is cast.
  await button(page, "Cast").click();
  await spell(page, "Hex").click();
  await expect(screen(page).locator("[data-cast-keeps]")).toContainText("While it is held, the app adds 1d6 Necrotic damage to every attack roll of theirs that hits the creature it is on");
  await expect(button(page, "Cast Hex")).toBeDisabled();
  await card(page, "Bandit").click();
  await expect(button(page, "Cast Hex")).toBeDisabled();
  await screen(page).locator("[data-cast-choice]").selectOption("Wisdom");
  await button(page, "Cast Hex").click();
  await expect(screen(page).locator(".book-line").filter({ hasText: "Hex" }).last()).toContainText("for Wisdom");

  // Eldritch Blast hits on a 12 and 5 more: 1d10 Force, and the Hex's d6 with no tick asked for.
  await button(page, "Cast").click();
  await spell(page, "Eldritch Blast").click();
  await card(page, "Bandit").click();
  const blast = screen(page).locator("[data-cast]").last();
  await expect(blast).toContainText("Eldritch Blast");
  await blast.getByRole("button", { name: "Dice" }).click();
  await expect(blast).toContainText("Hex: 1d6 Necrotic damage more.");
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn");
  await button(page, "End turn").click();
  await expect(card(page, "Sam Calloway")).toHaveAttribute("data-turn", "true", { timeout: 20_000 });

  // The bandit drops in this turn of Sam's: the curse waits for a later one.
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const bandit = world.people.find((p) => p.name === "Bandit")!.id;
  await json(await request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/book/hp`, { data: { personId: bandit, action: "damage", amount: 40, kind: "" } }));
  await expect(card(page, "Bandit")).toContainText(/dead/i);
  await button(page, "Cast").click();
  await expect(spell(page, "Hex")).toBeDisabled();
  await expect(spell(page, "Hex")).toHaveAttribute("title", "Hex moves on a later turn than the one its creature dropped in.");
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn");
  await button(page, "End turn").click();
  await expect(card(page, "Sam Calloway")).toHaveAttribute("data-turn", "true", { timeout: 20_000 });

  // A turn later it moves, for the Bonus Action and no spell slot.
  await button(page, "Cast").click();
  await spell(page, "Hex").click();
  await expect(screen(page)).toContainText("The creature it is on is down. Press the one it moves to, then move it.");
  await expect(screen(page).locator("[data-cast-choice]")).toHaveCount(0);
  await card(page, "Bandit 2").click();
  await button(page, "Move Hex").click();
  await expect(screen(page).locator(".book-line").filter({ hasText: "Hex" }).last()).toContainText("is now on Bandit 2");
  await button(page, "Cast").click();
  await spell(page, "Eldritch Blast").click();
  await card(page, "Bandit 2").click();
  const second = screen(page).locator("[data-cast]").last();
  await second.getByRole("button", { name: "Dice" }).click();
  await expect(second).toContainText("Hex: 1d6 Necrotic damage more.");
});

test("the cast form shares darts out among those ticked, and asks for the skill Guidance is for", async ({ page, request }) => {
  await ready(page, request, "wizard", 3, ["Magic Missile", "Guidance"]);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  await form.getByLabel("Which spell").selectOption("Magic Missile");
  await expect(form.locator("[data-cast-shots-most]")).toHaveText("Three darts, at one creature or shared out.");
  await expect(form.locator("[data-cast-plan]")).toContainText("No roll: each one strikes for 1d4 + 1 Force damage.");
  const whom = form.getByRole("group", { name: "Cast at" });
  await whom.getByLabel("Sarah").check();
  await whom.getByLabel("Walter Brask").check();
  const shots = form.locator("[data-cast-shots]");
  await expect(shots.locator("[data-cast-shot-count]")).toHaveText(["Sarah: 2", "Walter Brask: 1"]);
  await shots.getByRole("button", { name: "One dart more at Walter Brask" }).click();
  await expect(shots.locator("[data-cast-shot-count]")).toHaveText(["Sarah: 1", "Walter Brask: 2"]);
  await form.getByRole("button", { name: "Cast it" }).click();
  const line = page.locator("[data-cast]").last();
  await expect(line).toContainText("Magic Missile");
  // 1d4 + 1 a dart, a 3 on each die.
  await expect(line).toContainText("4 Force damage");
  await expect(line).toContainText("8 Force damage");

  // Guidance: no skill, no casting. With nobody ticked it is on its caster.
  await form.getByLabel("Which spell").selectOption("Guidance");
  await whom.getByLabel("Sarah").uncheck();
  await whom.getByLabel("Walter Brask").uncheck();
  await expect(form.locator("[data-cast-self]")).toHaveText("With nobody ticked it is on Sam Calloway.");
  await expect(form.locator("[data-cast-keeps]")).toHaveText("While it is held, the app adds 1d4 to their ability checks with the chosen skill.");
  await expect(form.getByRole("button", { name: "Cast it" })).toBeDisabled();
  await form.locator("[data-cast-choice]").selectOption("Stealth");
  await form.getByRole("button", { name: "Cast it" }).click();
  await expect(page.locator("[data-cast]").last()).toContainText("for Stealth");
});

test("True Strike is a tick beside an attack with a weapon, and the form says what it will come to before the roll", async ({ page, request }) => {
  await ready(page, request, "sorcerer", 5, ["True Strike"]);
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  const attack = page.getByRole("form", { name: "Attack" });
  const extras = attack.locator("[data-attack-extras]");
  await expect(attack.locator("[data-attack-plan]")).toContainText("A hit deals 1d8 Slashing.");
  await expect(extras).toContainText("this one attack is made with their spellcasting ability, and takes the Magic action. 1d6 Radiant damage more on a hit.");
  await extras.locator('[data-attack-extra="true-strike"]').check();
  // Charisma's 3 in place of Strength's 0, and at level 5 a d6 of Radiant damage.
  await expect(attack.locator("[data-attack-plan]")).toContainText("d20 +6 against Armor Class 13. A hit deals 1d8 + 3 Slashing plus 1d6 Radiant.");
  await expect(attack.locator("[data-attack-plan]")).toContainText("True Strike: made with their Charisma, 3 in place of 0.");
  await attack.getByRole("button", { name: "Roll the attack" }).click();
  const blow = page.locator("[data-attack]").last();
  await expect(blow).toHaveAttribute("data-attack", "hit");
  await expect(blow).toContainText("True Strike: made with their Charisma, 3 in place of 0.");
  await expect(blow.locator(".book-numbers")).toContainText("9 damage. 31 of 40 Hit Points.");
});
