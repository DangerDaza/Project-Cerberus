import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openRoll, openSheet, openStory, replies, say } from "./helpers.ts";

// What a species lets its people choose, and what the app then does by itself:
// a Goliath's gift, a Dragonborn's breath, a lineage's spells, and a Human's
// Heroic Inspiration.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const pick = (scope: Locator, ask: string, option: string) => scope.locator(`[data-pick="${ask}"] [data-pick-option="${option}"] input`);

const SCORES = { str: 16, dex: 14, con: 14, int: 8, wis: 10, cha: 10 };
const vitals = { hpMax: 40, ac: 15, speed: 30, initiative: 9, resist: [], immune: [], vulnerable: [], deathSaves: true };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };

/** Sam as a Fighter of a species, saved as a sheet made before anyone was asked what it lets them choose. */
async function made(page: Page, request: APIRequestContext, species: string, more: { own?: { name: string; like: string }; born?: object; level?: number } = {}): Promise<{ worldId: string; storyId: number; sam: number }> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  let id = `species:${species}`;
  if (more.own) {
    const view = await json<RulebookWorldView>(await request.put(`/api/worlds/${at.worldId}/rulebook/species`, { data: { species: [{ name: more.own.name, about: "", like: `species:${more.own.like}`, speed: null, traits: [] }] } }));
    id = view.species![0]!.id;
  }
  const character = { cls: "class:fighter", level: more.level ?? 1, background: null, species: id, choices: null, ...(more.born ? { born: more.born } : {}) };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, { data: { scores: SCORES, proficiency: 2, saves: ["str", "con"], vitals, attacks: [longsword], character } }));
  await page.reload();
  await finished(page);
  return { ...at, sam };
}

async function blows(page: Page): Promise<void> {
  await composer(page).fill("I step into the yard. This comes to blows: against Ogre; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

test("a Goliath made earlier is given their gift on the sheet, and it goes with a hit in a fight, as often as the book says", async ({ page, request }) => {
  const { worldId, storyId, sam } = await made(page, request, "goliath");
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const gifts = sheet.locator("[data-sheet-born]");
  await expect(gifts.locator("[data-born-sum]")).toHaveText("Still to choose: Giant Ancestry");
  await expect(gifts.locator('[data-pick="gift"] [data-pick-option]')).toHaveCount(6);
  await pick(gifts, "gift", "fire").check();
  await expect(gifts.locator("[data-born-sum]")).toHaveText("Fire's Burn (Fire Giant)");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(view.sheets[sam]!.character).toMatchObject({ born: { gift: "fire" } });

  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await blows(page);
  await button(page, "Attack").click();
  const tick = screen(page).getByRole("button", { name: /^Fire's Burn/ });
  await tick.click();
  await expect(tick).toHaveAttribute("aria-pressed", "true");
  await card(page, "Ogre").click();
  // 3 and 3 with the sword, and 3 of Fire.
  await expect(screen(page).locator("[data-attack]").last()).toContainText("Fire");
  // One of two uses is gone, and Undo's own way gives it back.
  await button(page, "Features").click();
  await expect(screen(page).locator('[data-counted="giant-ancestry"] b')).toHaveText(/^1 of 2/);
  await screen(page).getByRole("group", { name: "Class features" }).getByRole("button", { name: "Close" }).click();
  await button(page, "Take it back").click();
  await button(page, "Features").click();
  await expect(screen(page).locator('[data-counted="giant-ancestry"] b')).toHaveText(/^2 of 2/);
});

test("a species of the world's own that plays as a Dragonborn chooses a dragon and breathes its breath", async ({ page, request }) => {
  const { worldId, storyId } = await made(page, request, "dragonborn", { own: { name: "Skyfolk", like: "dragonborn" } });
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const gifts = sheet.locator("[data-sheet-born]");
  await expect(gifts).toContainText("What being a Skyfolk lets them choose");
  await pick(gifts, "ancestry", "blue").check();
  await expect(gifts.locator("[data-born-sum]")).toHaveText("Blue: Lightning");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();

  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await blows(page);
  await button(page, "Features").click();
  await screen(page).locator('[data-action="breath-weapon"] .use-name').click();
  await screen(page).getByRole("group", { name: "Class features" }).getByLabel("Ogre").check();
  await screen(page).locator("[data-use-go]").click();
  await expect(screen(page).locator('[data-counted="breath-weapon"] b')).toHaveText(/^1 of 2/);
  await screen(page).getByRole("group", { name: "Class features" }).getByRole("button", { name: "Close" }).click();
  await expect(screen(page).locator("[data-use]").last()).toContainText("breathes out");
  await expect(card(page, "Ogre")).not.toContainText("Unhurt");
});

test("a Human is offered one of their dice again, once a day, and nothing is offered after that", async ({ page, request }) => {
  const { worldId, storyId } = await made(page, request, "human", { born: { size: "medium", feat: "skilled", trained: ["stealth", "arcana", "history"] } });
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await openRoll(page);
  const check = page.getByRole("form", { name: "Roll a check" });
  await check.locator('[data-roll-choice="check stealth"]').click();
  await check.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(check).toBeHidden();
  const again = page.locator("[data-inspire]").getByRole("button", { name: /^Throw the 12 on the d20 again$/ });
  await again.click();
  await expect(page.locator("[data-inspire]")).toHaveCount(0);
  await expect(page.locator(".check-line").last()).toContainText("Heroic Inspiration");
});

test("the narrator waits while a failed roll it asked for can be thrown again, and writes on once it is thrown or let stand", async ({ page, request }) => {
  const { worldId, storyId } = await made(page, request, "human", { born: { size: "medium", feat: "alert" } });
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  const strip = page.locator("[data-inspire]");
  const roll = page.getByRole("region", { name: "The narrator asks for a roll" }).getByRole("button", { name: "Roll", exact: true });

  // 12 on the die and Strength 3 is 15: enough for medium, and nothing is waited for.
  await say(page, "I haul myself over the wall. This needs a roll: Strength (Athletics), medium.");
  const first = await replies(page).count();
  await roll.click();
  await expect(replies(page)).toHaveCount(first + 1);
  await finished(page);

  // Not enough for 20: the die can be thrown again, and the narrator has not written what came of it.
  await say(page, "I try the higher wall. This needs a roll: Strength (Athletics), hard.");
  const second = await replies(page).count();
  await roll.click();
  await expect(strip.locator("[data-inspire-stand]")).toHaveText("Let it stand");
  await page.waitForTimeout(1_500);
  await expect(replies(page)).toHaveCount(second);
  await strip.locator("[data-inspire-stand]").click();
  await expect(replies(page)).toHaveCount(second + 1);
  await finished(page);
  await expect(strip).toHaveCount(0);

  // Thrown again it is a 12 once more, the inspiration is spent, and the story goes on by itself.
  await say(page, "I try the highest wall. This needs a roll: Strength (Athletics), hard.");
  const third = await replies(page).count();
  await roll.click();
  await strip.getByRole("button", { name: "Throw the 12 on the d20 again" }).click();
  await expect(replies(page)).toHaveCount(third + 1);
  await finished(page);
  await expect(page.locator(".check-line").last()).toContainText("Heroic Inspiration");
  await expect(strip).toHaveCount(0);
});

/** An Ogre's hit on a Goliath with an Armor Class of 15 stops the fight, and the gift answers it. */
async function answered(page: Page, request: APIRequestContext, press: (at: Locator) => Promise<void>): Promise<void> {
  const { worldId, storyId } = await made(page, request, "goliath", { born: { gift: "stone" } });
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await blows(page);
  await press(button(page, "End turn"));
  const offer = screen(page).locator("[data-fight-answer]");
  const stone = offer.locator('[data-answer="stones-endurance"]');
  await expect(stone).toBeVisible({ timeout: 15_000 });
  await expect(stone).toHaveText(/^Stone's Endurance1d12 \+2 would come off its \d+ damage\.$/);
  // It is offered in one place, and the Ogre's turn waits for it.
  await expect(screen(page).getByRole("button", { name: /Stone's Endurance/ })).toHaveCount(1);
  expect((await stone.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  const hp = async (): Promise<number> => Number(/(\d+) of 40/.exec((await card(page, "Sam Calloway").textContent()) ?? "")![1]);
  const before = await hp();
  await press(stone);
  await expect(offer).toHaveCount(0);
  await expect(card(page, "Sam Calloway")).toHaveAttribute("data-turn", "true", { timeout: 15_000 });
  // 3 on the die and 2 for Constitution 14.
  expect(await hp()).toBe(before + 5);
  await expect(screen(page).locator("[data-attack]").last()).toContainText("Stone's Endurance answered it.");
  await expect(screen(page).getByRole("button", { name: /Stone's Endurance/ })).toHaveCount(0);
}

test("an enemy's hit waits for a Stone Goliath, and the blow is made again with that much less of it", async ({ page, request }) => {
  await answered(page, request, (at) => at.click());
});

test("a new character is asked in the steps, and one answer opens the next question", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const start = sheet.locator("[data-sheet-from-class]");
  const box = (label: string): Locator => start.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select");
  await box("Class").selectOption({ label: "Fighter" });
  await box("Level").fill("1");
  await box("Background").selectOption({ label: "Soldier" });
  await box("Species").selectOption({ label: "Elf" });
  await start.getByRole("button", { name: "Make the choices step by step" }).click();
  const step = sheet.locator('[data-maker-step="species"]');
  await expect(sheet.locator("[data-maker-open]")).toContainText("Species: Elven Lineage.");
  await expect(step.locator('[data-pick="cantrip"]')).toHaveCount(0);
  await pick(step, "lineage", "high").check();
  await expect(step.locator('[data-pick="cantrip"]')).toHaveCount(1);
  await expect(sheet.locator("[data-maker-open]")).not.toContainText("Species: Elven Lineage.");
  await pick(step, "lineage", "drow").check();
  await expect(step.locator('[data-pick="cantrip"]')).toHaveCount(0);
});

test("what was chosen stays once it is saved, and a new level lets one spell of Magic Initiate go", async ({ page, request }) => {
  const born = { size: "medium", feat: "magic-initiate", list: "wizard", spells: ["Light", "Mending"], spell: "Shield" };
  const { worldId, sam } = await made(page, request, "human", { born });
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const gifts = sheet.locator("[data-sheet-born]");
  await gifts.locator("summary").first().click();
  await expect(gifts.locator('[data-pick="feat"] [data-pick-hold]')).toHaveText("Chosen once, with the species, and it stays.");
  await expect(pick(gifts, "feat", "magic-initiate")).toBeDisabled();
  await expect(pick(gifts, "feat", "alert")).toBeDisabled();
  await expect(gifts.locator('[data-pick="spells"] [data-pick-hold]')).toContainText("Those saved stay until they gain a level");
  await expect(pick(gifts, "spells", "Light")).toBeDisabled();
  // The ability was never chosen, so it still can be.
  await expect(pick(gifts, "ability", "int")).toBeEnabled();

  const kept = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
  const save = (level: number, spells: string[]) =>
    request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: { ...kept, character: { ...kept.character!, level, born: { ...born, spells } } } });
  const refused = await save(1, ["Light", "Fire Bolt"]);
  expect(refused.status()).toBe(409);
  expect(await refused.text()).toContain("Mending stays theirs until then.");
  expect((await save(2, ["Light", "Fire Bolt"])).ok()).toBe(true);
});

test("a High Elf's own cantrip is shown as theirs, and stays until a Long Rest", async ({ page, request }) => {
  const { worldId } = await made(page, request, "elf", { born: { lineage: "high" } });
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const gifts = sheet.locator("[data-sheet-born]");
  await gifts.locator("summary").first().click();
  await expect(gifts.locator('[data-pick="cantrip"] [data-pick-hold]')).toHaveText("Prestidigitation stays until they finish a Long Rest.");
  await expect(pick(gifts, "cantrip", "Prestidigitation")).toBeChecked();
  await expect(pick(gifts, "cantrip", "Prestidigitation")).toBeDisabled();
  await expect(pick(gifts, "cantrip", "Light")).toBeDisabled();
});

test.describe("on a small touch screen", () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

  test("a hit is answered with a thumb", async ({ page, request }) => {
    await answered(page, request, (at) => at.tap());
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("the choices, the breath and the die thrown again fit a phone and a finger", async ({ page, request }) => {
    const { worldId, storyId } = await made(page, request, "human");
    const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
    const gifts = sheet.locator("[data-sheet-born]");
    await pick(gifts, "feat", "magic-initiate").check();
    await pick(gifts, "list", "wizard").check();
    await expect(gifts.locator('[data-pick="spells"]')).toBeVisible();
    const short = await gifts.evaluate((el) => [...el.querySelectorAll("label.pick, summary, button")].filter((b) => b.getClientRects().length > 0 && b.getBoundingClientRect().height < 43.5).map((b) => b.textContent));
    expect(short).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(sheet).toBeHidden();

    await page.goto(`/#/world/${worldId}/story/${storyId}`);
    await finished(page);
    await blows(page);
    await button(page, "Attack").tap();
    await card(page, "Ogre").tap();
    const again = page.locator("[data-inspire] button");
    await expect(again.first()).toBeVisible();
    for (const b of await again.all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
