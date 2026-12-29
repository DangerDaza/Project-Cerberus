import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import { subclassFile, type OwnSubclass } from "../../src/shared/rulebook-subclass.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { readFile } from "node:fs/promises";
import { inkThief, inkWitness, reedCaptain, tideClerk, weatherVane } from "../helpers/subclass.ts";
import { composer, finished, json, openRoll, openSheet, openStory, told, offMap } from "./helpers.ts";

// A world's own subclasses: brought in as files, saved as files, chosen on a
// sheet, and played in a fight and on a check.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const pick = (scope: Locator, ask: string, option: string) => scope.locator(`[data-pick="${ask}"] [data-pick-option="${option}"] input`);
const asFile = (s: OwnSubclass) => ({ name: `${s.id}.json`, mimeType: "application/json", buffer: Buffer.from(subclassFile(s)) });

/** Strength enough that a 12 on the Ogre's d20 is not. */
const SCORES = { str: 22, dex: 14, con: 14, int: 8, wis: 10, cha: 10 };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };

/** Sam as a Fighter of level 5 with no subclass yet, in a world played the Full way. */
async function fighter(page: Page, request: APIRequestContext, ac = 15): Promise<{ worldId: string; storyId: number; sam: number }> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { hpMax: 40, ac, speed: 30, initiative: 9, resist: [], immune: [], vulnerable: [], deathSaves: true };
  const character = { cls: "class:fighter", level: 5, background: null, species: "species:orc", choices: null };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, { data: { scores: SCORES, proficiency: 3, saves: ["str", "con"], vitals, attacks: [longsword], character } }));
  return { ...at, sam };
}

const taken = { id: "reed-captain", picks: { knack: ["hook", "wake"] } };

/** The same with the Reed Captain on the sheet already, and the fight begun. */
async function fighting(page: Page, request: APIRequestContext, ac?: number): Promise<{ worldId: string; storyId: number }> {
  const at = await fighter(page, request, ac);
  const files = [{ name: "a.json", text: subclassFile(reedCaptain) }];
  const view = await json<RulebookWorldView>(await request.post(`/api/worlds/${at.worldId}/rulebook/subclasses`, { data: { files } }));
  const sheet = view.sheets[at.sam]!;
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: { ...sheet, character: { ...sheet.character, path: taken } } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I step into the yard. This comes to blows: against Ogre; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await offMap(page);
  return at;
}

test("files bring subclasses into a world, one is saved as a file again, and one is chosen on a sheet", async ({ page, request }) => {
  const { worldId, sam } = await fighter(page, request);
  await page.goto(`/#/world/${worldId}/rulebook`);
  const section = page.locator("[data-own-subclasses]");
  await expect(section).toContainText("only the rule book's subclasses");
  await section.locator('input[type="file"]').setInputFiles([asFile(reedCaptain), asFile(inkThief)]);
  await expect(section).toContainText("2 subclasses are in this world.");
  await expect(section.locator("[data-own-subclass]")).toHaveCount(2);

  // A file that is none says what is wrong with it, and nothing is changed.
  await section.locator('input[type="file"]').setInputFiles([{ name: "letter.json", mimeType: "application/json", buffer: Buffer.from('{"dear":"Sam"}') }]);
  await expect(section.locator(".notice")).toContainText("letter.json");
  await expect(section.locator("[data-own-subclass]")).toHaveCount(2);

  // What is saved is what was brought in.
  await section.locator('[data-own-subclass="reed-captain"]').click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.locator("[data-own-subclass-save]").click()]);
  expect(JSON.parse(await readFile(await saved.path(), "utf8"))).toEqual(JSON.parse(subclassFile(reedCaptain)));
  await page.getByRole("button", { name: "Close", exact: true }).last().click();

  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const box = sheet.locator("[data-sheet-subclass]");
  await expect(box.locator("[data-subclass-sum]")).toHaveText("Not chosen yet");
  await expect(box.locator("[data-subclass-choose]").getByRole("radio")).toHaveCount(2);
  await told(box, "Their subclass", "reed-captain").check();
  await expect(box.locator('[data-pick="own-knack"]')).toContainText("Pulls someone down.");
  await pick(box, "own-knack", "hook").check();
  await pick(box, "own-knack", "wake").check();
  await expect(box.locator("[data-subclass-sum]")).toContainText("Reed Captain");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet).toBeHidden();
  const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(view.sheets[sam]!.character!.path).toMatchObject({ id: "reed-captain", picks: { knack: ["hook", "wake"] } });

  // Saved, it stays: the subclass is chosen once, and so is what its file gives no way to change.
  const again = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await expect(again.locator("[data-sheet-subclass] [data-subclass-choose] input")).toBeDisabled();
  await expect(again.locator('[data-pick="own-knack"] [data-pick-hold]')).toHaveText("Chosen once: it stays as saved.");
  await expect(pick(again, "own-knack", "hook")).toBeDisabled();
  await again.locator("[data-sheet-subclass]").screenshot({ path: test.info().outputPath("held.png") });

  // Taken out, whoever has it keeps their choice and plays without it.
  await page.goto(`/#/world/${worldId}/rulebook`);
  await section.locator('[data-own-subclass="reed-captain"]').click();
  await page.locator("[data-own-subclass-remove]").click();
  await page.getByRole("button", { name: "Take it out", exact: true }).click();
  await expect(section.locator("[data-own-subclass]")).toHaveCount(1);
});

test("a new level lets one knack be replaced, and holds the others", async ({ page, request }) => {
  const { worldId, sam } = await fighter(page, request);
  const first = reedCaptain.features[0]!;
  const captain: OwnSubclass = { ...reedCaptain, features: [{ ...first, picks: [{ ...first.picks![0]!, swaps: "level" }] }, ...reedCaptain.features.slice(1)] };
  const view = await json<RulebookWorldView>(await request.post(`/api/worlds/${worldId}/rulebook/subclasses`, { data: { files: [{ name: "a.json", text: subclassFile(captain) }] } }));
  const sheet = view.sheets[sam]!;
  await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: { ...sheet, experience: 14_000, character: { ...sheet.character, path: taken } } }));

  const box = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await expect(pick(box, "own-knack", "hook")).toBeDisabled();
  await box.locator("[data-level-open]").click();
  const rise = box.locator("[data-level-up]");
  await expect(rise.locator("[data-subclass-choose] input")).toBeDisabled();
  await expect(rise.locator('[data-pick="own-knack"] [data-pick-hold]')).toHaveText("With the new level, one that is saved can be replaced.");
  await pick(rise, "own-knack", "hook").uncheck();
  await expect(pick(rise, "own-knack", "wake")).toBeDisabled();
  await pick(rise, "own-knack", "true").check();
  await rise.screenshot({ path: test.info().outputPath("rising.png") });
  await box.getByRole("button", { name: "Save", exact: true }).click();
  await expect(box).toBeHidden();
  const after = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(after.sheets[sam]!.character).toMatchObject({ level: 6, path: { picks: { knack: ["wake", "true"] } } });
});

test("what it lets go with an attack is a press on the fight screen, and is spent on a hit", async ({ page, request }) => {
  await fighting(page, request);
  await button(page, "Attack").click();
  await screen(page).getByRole("button", { name: /^Boathook/ }).click();
  await card(page, "Ogre").click();
  await expect(screen(page).locator("[data-attack]").last()).toContainText("Ogre");
  await expect(screen(page)).toContainText("pulled off their feet");
  await expect(card(page, "Ogre")).toContainText("on the ground");
  await button(page, "Features").click();
  await expect(screen(page).locator('[data-counted="own-sparks"] b')).toHaveText(/^2 of 3/);
  // Something that lasts is on the card of whoever has it.
  await screen(page).locator('[data-action="own-brace"] .use-name').click();
  await screen(page).locator("[data-use-go]").click();
  await screen(page).getByRole("group", { name: "Class features" }).getByRole("button", { name: "Close" }).click();
  await expect(card(page, "Sam Calloway")).toContainText("Armor Class +3");
  // Undo gives back what it cost.
  await button(page, "Take it back").click();
  await expect(card(page, "Sam Calloway")).not.toContainText("Armor Class +3");
});

test("a blow that misses can be answered, and the answer is offered once", async ({ page, request }) => {
  await fighting(page, request, 25);
  await button(page, "End turn").click();
  const answer = screen(page).getByRole("button", { name: /\(Answer\)$/ });
  await expect(answer.first()).toBeVisible({ timeout: 15_000 });
  await answer.first().click();
  await expect(answer).toHaveCount(0);
  await expect(screen(page).locator("[data-attack]").last()).toContainText("strikes back");
});

test("a check takes a die of it when the skill is one it is for", async ({ page, request }) => {
  const at = await fighter(page, request);
  const view = await json<RulebookWorldView>(await request.post(`/api/worlds/${at.worldId}/rulebook/subclasses`, { data: { files: [{ name: "a.json", text: subclassFile(reedCaptain) }] } }));
  const sheet = view.sheets[at.sam]!;
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: { ...sheet, character: { ...sheet.character, path: taken } } }));
  await page.reload();
  await finished(page);
  await openRoll(page);
  const check = page.getByRole("form", { name: "Roll a check" });
  await expect(check.locator("[data-check-adds]")).toHaveCount(0);
  await check.locator(".field").filter({ hasText: "Picking a skill" }).locator("select").selectOption("stealth");
  await check.locator('[data-check-adds="own-watch"]').check();
  await check.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(check).toBeHidden();
  await expect(page.locator(".check-why", { hasText: "Watch" })).toHaveCount(1);
});

/** Sam as a caster of level 6 whose subclass is one of the world's own, with the fight begun. */
async function casting(page: Page, request: APIRequestContext, own: OwnSubclass, ability: "int" | "cha", spells: string[]): Promise<void> {
  const at = await fighter(page, request);
  const view = await json<RulebookWorldView>(await request.post(`/api/worlds/${at.worldId}/rulebook/subclasses`, { data: { files: [{ name: "a.json", text: subclassFile(own) }] } }));
  const sheet = view.sheets[at.sam]!;
  const list = spells.map((name) => ({ name, per: 0, asLevel: 0 }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: { ...sheet, casting: { ability, level: 6, slots: [4, 3, 3, 0, 0, 0, 0, 0, 0], pact: null, saveDc: null, attack: null, spells: list }, character: { ...sheet.character, cls: `class:${own.cls}`, level: 6, path: { id: own.id, picks: {} } } } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I step into the yard. This comes to blows: against Ogre; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await offMap(page);
}
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });

test("in a fight a spell can be cast for something counted, and its damage turned", async ({ page, request }) => {
  await casting(page, request, weatherVane, "cha", ["Fire Bolt"]);
  await button(page, "Cast").click();
  await spell(page, "Hold Person").click();
  await expect(screen(page).locator("[data-cast-points]")).toContainText("For 2 of Sorcery Points");
  await expect(screen(page).locator("[data-cast-points]")).toContainText("6 left");
  await spell(page, "Fire Bolt").click();
  await expect(screen(page).locator("[data-cast-points]")).toHaveCount(0);
  await screen(page).locator("[data-cast-turned]").click();
  await card(page, "Ogre").click();
  await expect(screen(page)).toContainText("Psychic");
});

test("in a fight a spell can be cast at once after another, and to answer a blow", async ({ page, request }) => {
  // An Enchantment that takes hold of an Ogre: Hold Person is for a Humanoid, and an Ogre is a Giant (docs/rulebook.md R128).
  await casting(page, request, tideClerk, "int", ["Hideous Laughter"]);
  await button(page, "Cast").click();
  await spell(page, "Hideous Laughter").click();
  await card(page, "Ogre").click();
  await button(page, "Cast Hideous Laughter").click();
  await button(page, "Cast").click();
  await expect(spell(page, "Hideous Laughter")).toBeDisabled();
  await spell(page, "Misty Step").click();
  await expect(screen(page).locator("[data-cast-way]")).toContainText("it takes no action and no spell slot");
  await button(page, "Cast Misty Step").click();
  await button(page, "Cast").click();
  await expect(spell(page, "Misty Step")).toBeDisabled();
});

test("a blow just taken is answered with a spell on the fight screen, once", async ({ page, request }) => {
  await casting(page, request, tideClerk, "int", []);
  await button(page, "End turn").click();
  const answer = screen(page).locator("[data-fight-escapes]").getByRole("button", { name: "Cast Misty Step" });
  await expect(answer).toBeVisible({ timeout: 15_000 });
  await answer.click();
  await expect(answer).toHaveCount(0);
});

test("an enemy's turn stops at a hit a subclass can answer, and asks how much is spent on it", async ({ page, request }) => {
  await casting(page, request, inkWitness, "cha", []);
  await button(page, "End turn").click();
  const offer = screen(page).locator("[data-fight-answer]");
  await expect(offer.locator('[data-answer="own-blot"] b')).toHaveText(["Blot (1)", "Blot (2)", "Blot (3)"], { timeout: 15_000 });
  await offer.getByRole("button", { name: "Blot (2)" }).click();
  await expect(offer).toHaveCount(0);
  await expect(screen(page)).toContainText("blots it out");
});
